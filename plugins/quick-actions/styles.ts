export const QUICK_ACTIONS_CSS = `
/* ===== Floating Excalibur / FX Console Command Palette ===== */
.qa-palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99990;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 11vh 16px 24px;
  background: rgba(8, 10, 14, 0.44);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  animation: qaFadeIn 90ms ease-out;
}
@keyframes qaFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
.qa-palette {
  width: min(680px, 94vw);
  max-height: 76vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--divider-strong, rgba(128,128,128,0.28));
  background: var(--surface-overlay, #1b1c21);
  color: var(--text-primary, #f4f4f5);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(255,255,255,0.06);
  font-family: inherit;
  font-size: 13px;
}
.qa-pal-search-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--divider, rgba(128,128,128,0.18));
  background: var(--background, #141519);
}
.qa-pal-bolt {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  background: color-mix(in oklab, var(--primary, #f97316) 18%, transparent);
  color: var(--primary, #f97316);
  font-size: 12px;
  font-weight: 700;
}
.qa-pal-input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--text-primary, #f4f4f5);
  font: inherit;
  font-size: 14.5px;
  font-weight: 500;
  line-height: 1.4;
}
.qa-pal-input::placeholder {
  color: var(--text-tertiary, #71717a);
  font-weight: 400;
}
.qa-pal-esc {
  flex: 0 0 auto;
  font-size: 10.5px;
  color: var(--text-tertiary, #71717a);
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--divider, rgba(128,128,128,0.22));
  background: var(--surface-raised, #1f2026);
  cursor: pointer;
}
.qa-pal-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--divider, rgba(128,128,128,0.16));
  background: var(--surface-raised, #191a1f);
  overflow-x: auto;
  scrollbar-width: none;
}
.qa-pal-tabs::-webkit-scrollbar { display: none; }
.qa-pal-tab {
  flex: 0 0 auto;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-tertiary, #8b8d98);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 100ms ease;
}
.qa-pal-tab:hover {
  color: var(--text-primary, #f4f4f5);
  background: var(--surface-overlay, rgba(255,255,255,0.06));
}
.qa-pal-tab.is-active {
  color: var(--text-primary, #f4f4f5);
  background: color-mix(in oklab, var(--primary, #f97316) 16%, var(--surface-overlay, #23242b));
  border-color: color-mix(in oklab, var(--primary, #f97316) 42%, transparent);
  font-weight: 600;
}
.qa-pal-list {
  flex: 1 1 auto;
  min-height: 160px;
  max-height: 360px;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.qa-pal-empty {
  padding: 34px 16px;
  text-align: center;
  color: var(--text-tertiary, #8b8d98);
  font-size: 12px;
  line-height: 1.6;
}
.qa-pal-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid transparent;
  cursor: pointer;
  user-select: none;
  transition: background-color 90ms ease, border-color 90ms ease;
}
.qa-pal-row:hover {
  background: color-mix(in oklab, var(--text-primary, #ffffff) 4%, transparent);
}
.qa-pal-row.is-selected {
  background: color-mix(in oklab, var(--primary, #f97316) 13%, var(--surface-raised, #24252c));
  border-color: color-mix(in oklab, var(--primary, #f97316) 40%, transparent);
}
.qa-pal-row.is-disabled {
  opacity: 0.52;
}
.qa-pal-dot {
  width: 8px;
  height: 24px;
  border-radius: 4px;
  flex: 0 0 auto;
}
.qa-pal-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.qa-pal-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.qa-pal-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary, #f4f4f5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qa-pal-badge {
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-base, rgba(128,128,128,0.16));
  color: var(--text-secondary, #a1a1aa);
}
.qa-pal-badge.is-macro {
  background: color-mix(in oklab, #8b5cf6 18%, transparent);
  color: #a78bfa;
}
.qa-pal-badge.is-preset {
  background: color-mix(in oklab, #0ea5e9 18%, transparent);
  color: #38bdf8;
}
.qa-pal-badge.is-arg {
  background: color-mix(in oklab, #10b981 18%, transparent);
  color: #34d399;
}
.qa-pal-badge.is-warn {
  background: color-mix(in oklab, #f59e0b 16%, transparent);
  color: #f59e0b;
}
.qa-pal-sub {
  font-size: 11px;
  color: var(--text-tertiary, #8b8d98);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qa-pal-right {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.qa-pal-star {
  border: 0;
  background: transparent;
  color: var(--text-tertiary, #71717a);
  font-size: 13px;
  line-height: 1;
  padding: 3px;
  border-radius: 4px;
  cursor: pointer;
}
.qa-pal-star.is-fav {
  color: #f59e0b;
}
.qa-pal-star:hover {
  background: var(--surface-base, rgba(128,128,128,0.16));
}
.qa-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid var(--divider-strong, rgba(128,128,128,0.28));
  background: var(--background, #141519);
  color: var(--text-secondary, #a1a1aa);
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.qa-kbd.is-idx {
  min-width: 28px;
  opacity: 0.72;
  font-weight: 500;
}
.qa-pal-param-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--divider, rgba(128,128,128,0.16));
  background: var(--surface-raised, #191a1f);
  font-size: 11px;
}
.qa-pal-param-label {
  font-weight: 600;
  color: var(--text-secondary, #a1a1aa);
}
.qa-pal-param-field {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary, #a1a1aa);
}
.qa-pal-param-input {
  width: 78px;
  height: 24px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--divider-strong, rgba(128,128,128,0.28));
  background: var(--background, #141519);
  color: var(--text-primary, #f4f4f5);
  font: inherit;
  font-size: 11px;
}
.qa-pal-param-text {
  width: 240px;
  max-width: 48vw;
}
.qa-pal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-top: 1px solid var(--divider, rgba(128,128,128,0.18));
  background: var(--background, #141519);
  font-size: 11px;
  color: var(--text-tertiary, #8b8d98);
}
.qa-pal-status {
  padding: 6px 12px;
  font-size: 11px;
  font-weight: 500;
  border-top: 1px solid var(--divider, rgba(128,128,128,0.16));
  background: color-mix(in oklab, #10b981 12%, var(--surface-raised, #191a1f));
  color: #34d399;
}
.qa-pal-status.is-err {
  background: color-mix(in oklab, #ef4444 12%, var(--surface-raised, #191a1f));
  color: #f87171;
}

/* ===== Studio Workspace Panel (.qa-root) ===== */
.qa-root {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  padding: 10px 12px;
  background: var(--background);
  color: var(--text-primary);
  font-size: 12px;
}
.qa-root.is-fullscreen,
.qa-root.is-fullscreen:popover-open {
  position: fixed;
  inset: 40px 0 0 0;
  width: 100vw;
  height: calc(100vh - 40px);
  max-width: none;
  max-height: none;
  margin: 0;
  border: 0;
  border-top: 1px solid var(--divider);
  padding: 12px 14px;
  background: var(--background);
  color: var(--text-primary);
  z-index: 99900;
  overflow: hidden;
  box-sizing: border-box;
}
.qa-topbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.qa-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.qa-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 650;
  color: var(--text-primary);
}
.qa-ctx-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.qa-ctx-pill.has-sel {
  border-color: color-mix(in oklab, var(--primary) 42%, transparent);
  background: color-mix(in oklab, var(--primary) 10%, var(--surface-raised));
  color: var(--text-primary);
}
.qa-top-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.qa-nav-row {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.qa-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
}
.qa-seg button {
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 100ms ease;
}
.qa-seg button:hover { color: var(--text-primary); }
.qa-seg button.is-active {
  background: var(--surface-overlay);
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}
.qa-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 110ms ease, border-color 110ms ease, color 110ms ease;
}
.qa-btn:hover:not(:disabled) {
  color: var(--text-primary);
  border-color: var(--divider-strong);
  background: var(--surface-overlay);
}
.qa-btn:disabled { opacity: 0.42; cursor: default; }
.qa-btn.is-primary {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--primary-foreground, #ffffff);
}
.qa-btn.is-primary:hover:not(:disabled) {
  background: var(--primary);
  color: var(--primary-foreground, #ffffff);
  filter: brightness(0.94);
}
.qa-btn.is-danger:hover:not(:disabled) {
  color: #ef4444;
  border-color: color-mix(in oklab, #ef4444 40%, transparent);
  background: color-mix(in oklab, #ef4444 10%, transparent);
}
.qa-btn.is-sm {
  height: 23px;
  padding: 0 8px;
  font-size: 10.5px;
}
.qa-toast {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 50;
  max-width: 88%;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--divider-strong);
  background: var(--surface-overlay);
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 500;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  text-align: center;
}
.qa-toast.is-err {
  border-color: color-mix(in oklab, #ef4444 45%, transparent);
  color: #ef4444;
}
.qa-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 2px;
}
.qa-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
}
.qa-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.qa-section-title {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--text-secondary);
}
.qa-deck-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 7px;
}
.qa-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  min-height: 68px;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: transform 90ms ease, border-color 110ms ease, background-color 110ms ease;
}
.qa-tile:hover:not(:disabled) {
  border-color: var(--divider-strong);
  transform: translateY(-1px);
}
.qa-tile:active:not(:disabled) {
  transform: translateY(0);
}
.qa-tile:disabled {
  opacity: 0.48;
  cursor: default;
}
.qa-tile-accent {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3.5px;
}
.qa-tile-top {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.qa-tile-title {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--text-primary);
}
.qa-tile-sub {
  font-size: 10.5px;
  color: var(--text-tertiary);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.qa-two-col {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}
.qa-stack-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.qa-list-pane {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: 10px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
}
.qa-editor-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
}
.qa-macro-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
  cursor: pointer;
}
.qa-macro-item.is-active {
  border-color: color-mix(in oklab, var(--primary) 55%, transparent);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--primary) 22%, transparent);
}
.qa-input {
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--divider);
  background: var(--background);
  color: var(--text-primary);
  font: inherit;
  font-size: 11.5px;
  outline: none;
  box-sizing: border-box;
}
.qa-input:focus { border-color: var(--divider-strong); }
.qa-select {
  height: 28px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--divider);
  background: var(--background);
  color: var(--text-primary);
  font: inherit;
  font-size: 11.5px;
}
.qa-step-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
}
.qa-step-head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.qa-key-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
}
.qa-recorder {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px dashed color-mix(in oklab, var(--primary) 65%, transparent);
  background: color-mix(in oklab, var(--primary) 12%, var(--background));
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
  outline: none;
}
.qa-color-dots {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.qa-color-dot {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 2px solid transparent;
  cursor: pointer;
}
.qa-color-dot.is-active {
  border-color: var(--text-primary);
  transform: scale(1.1);
}
.qa-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 99995;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 10, 14, 0.52);
  padding: 16px;
}
.qa-modal {
  width: min(520px, 94vw);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--divider-strong);
  background: var(--surface-overlay);
  color: var(--text-primary);
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.4);
}
.qa-textarea {
  width: 100%;
  min-height: 140px;
  padding: 8px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--background);
  color: var(--text-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  resize: vertical;
  box-sizing: border-box;
}
.qa-preset-chips {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.qa-scope-pills {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--divider);
  font-size: 11px;
  flex-wrap: wrap;
}
.qa-guide-banner {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.45;
}
.qa-guide-banner.is-warn {
  border-color: color-mix(in oklab, var(--primary) 45%, transparent);
  background: color-mix(in oklab, var(--primary) 10%, var(--surface-raised));
  color: var(--text-primary);
}
.qa-filter-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.qa-filter-pills {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.qa-pill-btn {
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--divider);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all 100ms ease;
}
.qa-pill-btn:hover {
  color: var(--text-primary);
  border-color: var(--divider-strong);
}
.qa-pill-btn.is-active {
  background: color-mix(in oklab, var(--primary) 16%, var(--surface-overlay));
  border-color: color-mix(in oklab, var(--primary) 45%, transparent);
  color: var(--text-primary);
  font-weight: 600;
}
.qa-action-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(228px, 1fr));
  gap: 7px;
}
.qa-action-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 7px;
  padding: 9px 10px 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
  color: var(--text-primary);
  overflow: hidden;
  cursor: pointer;
  transition: border-color 100ms ease, background-color 100ms ease;
}
.qa-action-card:hover {
  border-color: var(--divider-strong);
}
.qa-action-card.is-dim {
  opacity: 0.72;
}
.qa-action-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.qa-recorder.is-active {
  border-style: solid;
  border-color: var(--primary);
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--primary) 22%, transparent);
}
.qa-pal-badge.is-err {
  background: color-mix(in oklab, #ef4444 16%, transparent);
  color: #ef4444;
}
.qa-health-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--divider);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.qa-health-btn.is-ok {
  border-color: color-mix(in oklab, #10b981 36%, transparent);
  background: color-mix(in oklab, #10b981 10%, var(--surface-raised));
  color: #10b981;
}
.qa-health-btn.is-warn {
  border-color: color-mix(in oklab, #f59e0b 45%, transparent);
  background: color-mix(in oklab, #f59e0b 12%, var(--surface-raised));
  color: #f59e0b;
}
.qa-health-btn.is-err {
  border-color: color-mix(in oklab, #ef4444 50%, transparent);
  background: color-mix(in oklab, #ef4444 14%, var(--surface-raised));
  color: #ef4444;
}
.qa-conflict-drawer {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--divider-strong);
  background: var(--surface-raised);
}
.qa-probe-result {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
  font-size: 11px;
  line-height: 1.45;
  color: var(--text-secondary);
}
.qa-probe-result.is-wait {
  border-color: color-mix(in oklab, var(--primary) 50%, transparent);
  background: color-mix(in oklab, var(--primary) 10%, var(--surface-overlay));
  color: var(--text-primary);
}
.qa-probe-result.is-ok {
  border-color: color-mix(in oklab, #10b981 45%, transparent);
  background: color-mix(in oklab, #10b981 10%, var(--surface-overlay));
  color: #10b981;
}
.qa-probe-result.is-warn {
  border-color: color-mix(in oklab, #f59e0b 48%, transparent);
  background: color-mix(in oklab, #f59e0b 10%, var(--surface-overlay));
  color: #f59e0b;
}
.qa-probe-result.is-err {
  border-color: color-mix(in oklab, #ef4444 48%, transparent);
  background: color-mix(in oklab, #ef4444 10%, var(--surface-overlay));
  color: #ef4444;
}
.qa-hud-toast {
  position: fixed;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 99999;
  max-width: min(560px, 90vw);
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid color-mix(in oklab, #10b981 45%, var(--divider-strong));
  background: color-mix(in oklab, var(--surface-overlay, #18181b) 94%, transparent);
  color: var(--text-primary, #f4f4f5);
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qa-hud-toast.is-err {
  border-color: color-mix(in oklab, #ef4444 55%, var(--divider-strong));
  color: #f87171;
}
.qa-compact-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 6px;
}
.qa-compact-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  height: 36px;
  padding: 0 9px 0 11px;
  border-radius: 8px;
  border: 1px solid var(--divider);
  background: var(--surface-overlay);
  color: var(--text-primary);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  overflow: hidden;
  text-align: left;
  transition: border-color 100ms ease, transform 80ms ease;
}
.qa-compact-btn:hover {
  border-color: var(--divider-strong);
  transform: translateY(-1px);
}
.qa-compact-btn.is-dim {
  opacity: 0.62;
}
.qa-compact-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`;
