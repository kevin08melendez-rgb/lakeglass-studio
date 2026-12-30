# Lakeglass Studio 0.6 — PC asset library

The original Lakeglass Studio Sync task remains installed and unchanged. This **separate publisher** adds the reverse direction for approved mod assets. It uses your existing private `kevin08melendez-rgb/lakeglass-studio-sync` repository and Git for Windows authentication. Nothing is uploaded to the public website repository. The publisher never modifies approved mod source files, AGENTS.md, or workspace.json.

## One-time PC configuration

In your local **Master Planning & Architecture** Codex session, identify the actual mod source directories from the shared root instructions, then review each mod's own AGENTS.md. Create this local configuration (do not put it in a Git repository):

`%USERPROFILE%\LakeglassStudioSync\pc-assets-config.json`

Example only — replace the paths with actual, specifically approved asset directories:

```json
{
  "schema": 1,
  "mods": [
    {
      "name": "Lakeglass",
      "roots": [
        { "label": "resources", "path": "C:\\path\\to\\Lakeglass\\src\\main\\resources\\assets" },
        { "label": "designs", "path": "C:\\path\\to\\Lakeglass\\designs" }
      ]
    }
  ]
}
```

Use the dashboard names (Boxing, Latch, Lakeglass, Kinetic, SlowShot, Perspective, Veil, Basecamp, Instinct, FieldPlans, Ascent). Add real mod names not on the list when appropriate. Root labels must be unique within a mod. Only select project-owned or authorized assets. Do not select whole drives, the user profile, an entire game installation, a modpack's third-party jars, vanilla game assets, a general documents folder, secrets, source code, or credentials. Check JSON/model files for sensitive information. The script does not automatically assess content rights or detect every kind of secret.

Download `Lakeglass-PC-Assets-Setup.ps1` from Studio's PC asset library onto the Windows PC. Review the downloaded script locally. Run a read-only inventory first:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Lakeglass-PC-Assets-Setup.ps1" -ValidateOnly
```

Review the per-mod counts and skipped files. Confirm the actual roots are the intended originals. When the configuration is correct, run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Lakeglass-PC-Assets-Setup.ps1"
```

Git Credential Manager may need you to sign in; the script verifies that the repository is private and accessible before publishing. It does not log access tokens. The execution-policy flag applies to this one PowerShell process, not system policy.

The script publishes content-addressed assets and a catalog under `pc-assets/` in the private repo, keeping the normal Studio workspace intact. It creates a separate scheduled task named **Lakeglass Studio PC Assets** which updates every five minutes while you are signed into Windows. A non-fast-forward push is retried against the new remote commit rather than forced. When an approved file changes, its new revision becomes available in the Studio library. Removed files disappear from the current reference catalog, but may remain in private Git history. No editable Studio copy is deleted. Missing roots or over-limit inventories abort rather than publishing an incomplete replacement.

## On your iPad

Refresh Studio to 0.6 and open **PC asset library**. It uses your existing connected private sync token. The library checks for updates about every 45 seconds while open, and when returning to it. Choose a mod, search a filename or path, then tap an entry to see an image/text preview or download its original file. From a mod's dashboard, use **Browse PC assets**.

Importing a copy into an editable Studio project is optional. That copy is independent and is not silently replaced when the original changes. The PC reference catalog is not counted toward the existing 24 MB editable workspace sync limit. Large collections are fetched on demand rather than stored on the iPad. Images in editable projects are converted to PNG at a maximum dimension of 256 pixels; reference previews and original downloads retain original bytes.

## Supported files and limits

- Original images, texture metadata, model and asset JSON, Blockbench models, OBJ/MTL, GLTF/GLB, Blender and selected layered art files, personal authorized audio assets and fonts.
- Browser previews: common raster images and text/JSON. Other formats can be downloaded as originals; interactive rendering of arbitrary Java UI, Blender files or Blockbench models is not implemented.
- 8 MiB maximum per file; 512 MiB maximum unique asset bytes in the current catalog; 20,000 files maximum; 8 MiB maximum catalog JSON. Git history grows over time. Larger files remain on the PC; scan logs report skipped eligible files.
- Binary game installations, jar files, executable code, hidden files, junctions/symlinks, common build/cache/credential directories and suspicious filenames are excluded.
- The publisher only runs while the PC is powered on and signed in. The iPad needs network connectivity and a valid existing scoped sync token to retrieve live references.
- Check `%USERPROFILE%\LakeglassStudioSync\pc-assets.log` and Task Scheduler. Disable **Lakeglass Studio PC Assets** to stop uploads; do not disable **Lakeglass Studio Sync** if you want the existing incoming Codex workflow to continue. You may update the local config with additional approved roots as new mods are added.

## Codex workflow

Keep the existing shared AGENTS.md instructions. Codex should continue reading incoming/CODEX-HANDOFF.md and workspace.json before development; it should edit actual authorized source files locally, not the generated reference catalog. Updated asset originals within approved folders will be published by the scheduled task. For existing UI designs that only exist as rendered game screens or Java code, save actual screenshots or approved design references to a configured design folder. Do not invent existing designs or render unknown interfaces as though they were current source.
