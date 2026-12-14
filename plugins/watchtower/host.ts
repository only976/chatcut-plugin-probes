import { watch, type FSWatcher } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { defineDomain, domainTable } from "@deepseek-ai/dsh-storage-domain";
import type { PluginHostContext } from "@chatcut/plugin";
import { z } from "zod";

export const inject = ["storageDomain", "typert"];

const SUPPORTED_EXTS = new Set([
  ".mp4",
  ".mov",
  ".m4v",
  ".mkv",
  ".webm",
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".flac",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
]);

const bindingSchema = z.object({
  folderPath: z.string().min(1),
  active: z.boolean(),
  importedFiles: z.array(z.string()).max(1000),
  lastEvent: z.string().optional(),
});

const spec = defineDomain({
  name: "chatcut_watchtower",
  version: 1,
  tables: { projects: domainTable(bindingSchema) },
});

export class WatchtowerService extends TypertRemoteService {
  static inject = ["storageDomain", "typert"];

  constructor(private host: PluginHostContext) {
    super(host, "watchtower");
  }

  private async importFolderFiles(projectId: string, folderPath: string) {
    if (!this.host.assets || this.host.projectId !== projectId) {
      throw new Error("请在已打开的目标项目窗口内执行扫描导入");
    }
    const entries = await readdir(folderPath, { withFileTypes: true });
    const db = await this.host.storageDomain.open(spec);
    let record: z.infer<typeof bindingSchema> | undefined;
    try {
      record = db.table("projects").get(projectId);
    } finally {
      await db.close();
    }
    if (!record) return { imported: 0, totalTracked: 0 };

    const known = new Set(record.importedFiles);
    let imported = 0;
    let lastEvent = record.lastEvent;

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (entry.name.startsWith(".")) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTS.has(ext)) continue;
      if (known.has(entry.name)) continue;

      const fullPath = join(folderPath, entry.name);
      try {
        const info = await stat(fullPath);
        if (info.size === 0) continue;
        await this.host.assets.import({
          source: { type: "file", path: fullPath },
          name: entry.name,
        });
        known.add(entry.name);
        imported++;
        lastEvent = `已导入 ${entry.name}`;
      } catch (err) {
        lastEvent = `导入 ${entry.name} 失败: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    const updated = bindingSchema.parse({
      folderPath: record.folderPath,
      active: record.active,
      importedFiles: [...known].slice(-1000),
      lastEvent,
    });
    const db2 = await this.host.storageDomain.open(spec);
    try {
      await db2.table("projects").put(projectId, updated);
    } finally {
      await db2.close();
    }
    return { imported, totalTracked: updated.importedFiles.length };
  }

  @Remote async listAll(): Promise<{
    bindings: Record<
      string,
      {
        folderPath: string;
        active: boolean;
        importedCount: number;
        lastEvent?: string;
      }
    >;
  }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      const bindings: Record<
        string,
        {
          folderPath: string;
          active: boolean;
          importedCount: number;
          lastEvent?: string;
        }
      > = {};
      for (const [projectId, row] of db.table("projects").entries()) {
        bindings[projectId] = {
          folderPath: row.folderPath,
          active: row.active,
          importedCount: row.importedFiles.length,
          lastEvent: row.lastEvent,
        };
      }
      return { bindings };
    } finally {
      await db.close();
    }
  }

  @Remote async getProject(input: { projectId: string }): Promise<{
    binding: {
      folderPath: string;
      active: boolean;
      importedFiles: string[];
      lastEvent?: string;
    } | null;
  }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      const row = db.table("projects").get(input.projectId) ?? null;
      return { binding: row };
    } finally {
      await db.close();
    }
  }

  @Remote async bindFolder(input: {
    projectId: string;
    folderPath: string;
  }): Promise<{
    binding: {
      folderPath: string;
      active: boolean;
      importedFiles: string[];
      lastEvent?: string;
    };
  }> {
    const folderPath = input.folderPath.trim();
    if (!folderPath) throw new Error("目录路径不能为空");
    const db = await this.host.storageDomain.open(spec);
    let next: z.infer<typeof bindingSchema>;
    try {
      const prev = db.table("projects").get(input.projectId);
      const sameFolder = prev?.folderPath === folderPath;
      next = bindingSchema.parse({
        folderPath,
        active: true,
        importedFiles: sameFolder ? (prev?.importedFiles ?? []) : [],
        lastEvent: `已绑定目录 ${folderPath}`,
      });
      await db.table("projects").put(input.projectId, next);
    } finally {
      await db.close();
    }
    if (this.host.assets && this.host.projectId === input.projectId) {
      await this.importFolderFiles(input.projectId, folderPath);
    }
    const refreshed = await this.getProject({ projectId: input.projectId });
    return { binding: refreshed.binding ?? next };
  }

  @Remote async toggleActive(input: {
    projectId: string;
    active: boolean;
  }): Promise<{ active: boolean }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      const prev = db.table("projects").get(input.projectId);
      if (!prev) throw new Error("该项目未绑定同步目录");
      const next = bindingSchema.parse({
        ...prev,
        active: input.active,
        lastEvent: input.active ? "已开启监听" : "已暂停监听",
      });
      await db.table("projects").put(input.projectId, next);
      return { active: next.active };
    } finally {
      await db.close();
    }
  }

  @Remote async scanNow(input: {
    projectId: string;
  }): Promise<{ imported: number; totalTracked: number }> {
    const db = await this.host.storageDomain.open(spec);
    let row: z.infer<typeof bindingSchema> | undefined;
    try {
      row = db.table("projects").get(input.projectId);
    } finally {
      await db.close();
    }
    if (!row) throw new Error("请先选择要监听的本地目录");
    return this.importFolderFiles(input.projectId, row.folderPath);
  }

  @Remote async unbind(input: { projectId: string }): Promise<{ ok: boolean }> {
    const db = await this.host.storageDomain.open(spec);
    try {
      await db.table("projects").delete(input.projectId);
      return { ok: true };
    } finally {
      await db.close();
    }
  }
}

export function apply(ctx: PluginHostContext): void {
  ctx.plugin(WatchtowerService);

  ctx.inject(["project"], (projectCtx) => {
    const projectId = projectCtx.projectId;
    let watcher: FSWatcher | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let syncing = false;

    const closeWatcher = () => {
      watcher?.close();
      watcher = null;
    };

    const syncIfEnabled = async () => {
      if (syncing || !projectCtx.assets) return;
      syncing = true;
      try {
        const db = await projectCtx.storageDomain.open(spec);
        let row: z.infer<typeof bindingSchema> | undefined;
        try {
          row = db.table("projects").get(projectId);
        } finally {
          await db.close();
        }
        if (!row || !row.active) {
          closeWatcher();
          return;
        }
        if (!watcher) {
          try {
            watcher = watch(row.folderPath, () => {
              void syncIfEnabled();
            });
          } catch {
            // Directory may not exist temporarily
          }
        }
        const entries = await readdir(row.folderPath, { withFileTypes: true });
        const known = new Set(row.importedFiles);
        let added = 0;
        let lastEvent = row.lastEvent;
        for (const entry of entries) {
          if (!entry.isFile() || entry.name.startsWith(".")) continue;
          const ext = extname(entry.name).toLowerCase();
          if (!SUPPORTED_EXTS.has(ext) || known.has(entry.name)) continue;
          const fullPath = join(row.folderPath, entry.name);
          try {
            const info = await stat(fullPath);
            if (info.size === 0) continue;
            await projectCtx.assets.import({
              source: { type: "file", path: fullPath },
              name: entry.name,
            });
            known.add(entry.name);
            added++;
            lastEvent = `自动导入 ${entry.name}`;
          } catch {
            // File might still be copying; retry on next poll/event
          }
        }
        if (added > 0) {
          const db2 = await projectCtx.storageDomain.open(spec);
          try {
            await db2.table("projects").put(
              projectId,
              bindingSchema.parse({
                folderPath: row.folderPath,
                active: row.active,
                importedFiles: [...known].slice(-1000),
                lastEvent,
              }),
            );
          } finally {
            await db2.close();
          }
        }
      } catch {
        // Ignore transient fs errors
      } finally {
        syncing = false;
      }
    };

    timer = setInterval(() => {
      void syncIfEnabled();
    }, 3000);
    void syncIfEnabled();

    ctx.effect(() => () => {
      if (timer) clearInterval(timer);
      closeWatcher();
    });
  });
}
