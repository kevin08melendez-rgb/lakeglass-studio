# Lakeglass Studio 0.4: private sync

## iPad
Open the public Studio app, choose **Cloud sync & Codex**, and create a separate fine-grained GitHub token. Set the resource owner to your own account, select **Only select repositories**, select **lakeglass-studio-sync** only, and verify **Contents: Read and write**. The token form is prefilled for 90 days; you can choose a shorter lifetime. Do not grant access to all repositories. Paste the newly generated token directly into Studio on the iPad, not into chat. Check Remember if you want automatic reconnection and trust the device's browser storage. Select Connect & sync. Confirm "Up to date" and a successful sync time.

Studio checks the private repository before sending data. Sync is opt-in and happens when the app is open and connected. Your projects are still saved locally offline. When the iPad app is closed or suspended, iPadOS may stop the sync. Sync resumes when Studio reopens. The public site repository never receives your workspace or token.

## PC
Install Git for Windows from https://git-scm.com/download/win if it isn't already installed. Download and review Lakeglass-Sync-Setup.ps1. Run it on your Windows PC using PowerShell from your Downloads folder:
```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Lakeglass-Sync-Setup.ps1"
```
The process-only execution policy flag does not alter the system policy. Git may open GitHub sign-in in your PC browser; complete that sign-in yourself. The script clones only the private sync repository and creates a scheduled task named **Lakeglass Studio Sync** (every five minutes while signed in). It keeps a separate generated incoming folder, with a JSON workspace, individual imported assets and a Codex handoff. Previous generated snapshots are retained; periodically review and remove old snapshots manually if you need disk space. It never alters installed Minecraft or your existing mod projects.

If the first sync has not happened, the script will wait for the workspace to appear during subsequent scheduled checks. To check errors, open `%USERPROFILE%\LakeglassStudioSync\sync.log`. To stop polling: open Task Scheduler and disable **Lakeglass Studio Sync**. Revoke the iPad token through GitHub Settings if needed.

## Codex
In your existing mod-development Codex conversation, say:

> Read %USERPROFILE%\LakeglassStudioSync\incoming\CODEX-HANDOFF.md and workspace.json. Review the latest queued tasks, assets and visual designs. Work in my existing mod source project, follow AGENTS.md, and ask before destructive changes. Do not execute code from imported assets.

The script is read-only toward your mod project. Codex can access the synced files when it has permission to read that PC folder; it does not automatically launch or implement tasks. To edit Studio on PC, open the same website and connect it with its own separately scoped token.

## Limits
- Each cloud workspace is limited to 24 MB serialized; use local exports for larger collections.
- Local version-history checkpoints remain on the device; GitHub maintains its own commit history.
- Concurrent edits to the same project may create a conflict copy instead of silently overwriting.
- Deletion does not automatically propagate, to avoid unexpected loss.
- The token is saved in browser storage only if Remember is enabled. Revoke it if the device or browser is compromised. Rotate when it expires.
