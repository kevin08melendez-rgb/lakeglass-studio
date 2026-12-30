# Lakeglass Studio PC asset publisher. Read-only towards explicitly approved mod roots.
# Configuration: %USERPROFILE%\LakeglassStudioSync\pc-assets-config.json
param([switch]$SyncOnce,[switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'
$Utf8 = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $Utf8
$OutputEncoding = $Utf8
$Root = Join-Path $env:USERPROFILE 'LakeglassStudioSync'
$Config = Join-Path $Root 'pc-assets-config.json'
$Repo = Join-Path $Root 'publisher-repository'
$Log = Join-Path $Root 'pc-assets.log'
$Installed = Join-Path $Root 'Lakeglass-PC-Assets-Setup.ps1'
$RepoName = 'kevin08melendez-rgb/lakeglass-studio-sync'
$Url = "https://github.com/$RepoName.git"
$MaxFile = 8MB
$MaxTotal = 512MB
$MaxItems = 20000
$Extensions = @('.png','.jpg','.jpeg','.webp','.gif','.bmp','.tga','.json','.mcmeta','.bbmodel','.obj','.mtl','.gltf','.glb','.blend','.psd','.kra','.ase','.aseprite','.ogg','.wav','.mp3','.flac','.ttf','.otf')
$ExcludedDirs = @('.git','.github','.gradle','.idea','.vscode','node_modules','build','target','out','dist','logs','cache','caches','.minecraft','resourcepacks','shaderpacks','libraries','saves','config','credentials','secrets','run','runs')
function Git([string[]]$ArgsList) {
    $result = & $script:GitExe @ArgsList
    if ($LASTEXITCODE -ne 0) { throw "Git command failed (exit $LASTEXITCODE)." }
    return $result
}
function Hash-Bytes([byte[]]$Bytes) {
    $hasher = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($hasher.ComputeHash($Bytes))).Replace('-','').ToLowerInvariant() } finally { $hasher.Dispose() }
}
function Assert-PrivateRepo {
    # Reuse Git Credential Manager without displaying/storing its credential in this script.
    $request = "protocol=https`nhost=github.com`npath=$RepoName.git`n`n"
    $credential = $request | & $script:GitExe credential fill 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in required; run setup interactively.' }
    $password = ($credential | Where-Object { $_ -like 'password=*' } | Select-Object -First 1)
    if (!$password) { throw 'Git Credential Manager did not provide a GitHub credential.' }
    $token = $password.Substring(9)
    try {
        $headers = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
        $remote = Invoke-RestMethod -Uri "https://api.github.com/repos/$RepoName" -Headers $headers -UserAgent 'LakeglassStudioPC' -TimeoutSec 25 -MaximumRedirection 0
        if ($remote.private -ne $true -or $remote.full_name -ne $RepoName -or $remote.default_branch -ne 'main') { throw 'Expected private repository on main.' }
    } catch { throw 'Could not verify the designated repository is private and accessible. No assets uploaded.' }
    finally { $token = $null; $password = $null; $credential = $null; $headers = $null }
}
function Read-Inventory {
    if (!(Test-Path -LiteralPath $Config -PathType Leaf)) { throw "Missing $Config. Configure approved mod asset roots first (see PC-ASSETS-README.md)." }
    $cfg = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($cfg.schema -ne 1 -or !$cfg.mods -or @($cfg.mods).Count -gt 100) { throw 'Invalid PC asset configuration.' }
    $mods = [Collections.Generic.List[object]]::new()
    $unique = @{}
    $allNames = @{}
    $total = 0L
    $count = 0
    foreach ($mod in ($cfg.mods | Sort-Object name)) {
        $name = [string]$mod.name
        if ($name -notmatch '^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,63}$' -or $allNames.ContainsKey($name) -or !$mod.roots) { throw 'Invalid or duplicate mod configuration.' }
        $allNames[$name] = $true
        $labels = @{}
        $entries = [Collections.Generic.List[object]]::new()
        $skipped = 0
        foreach ($item in ($mod.roots | Sort-Object label)) {
            $label = [string]$item.label
            $path = [string]$item.path
            if ($label -notmatch '^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,63}$' -or $labels.ContainsKey($label)) { throw "Invalid or duplicate root label for $name." }
            $labels[$label] = $true
            if ($path -notmatch '^[a-zA-Z]:\\' -or !(Test-Path -LiteralPath $path -PathType Container)) { throw "Missing or non-local approved root for $name / $label. Existing catalog preserved." }
            $dir = Get-Item -LiteralPath $path -Force
            if ($dir.FullName.TrimEnd('\') -eq $dir.Root.FullName.TrimEnd('\') -or $dir.FullName.TrimEnd('\') -eq $env:USERPROFILE.TrimEnd('\') -or $dir.FullName.StartsWith($Root+'\',[StringComparison]::OrdinalIgnoreCase) -or $dir.FullName -eq $Root) { throw "Root for $name / $label is too broad or inside the sync folder." }
            $ancestor = $dir
            while ($ancestor) {
                if (($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $ExcludedDirs -contains $ancestor.Name) { throw "Blocked linked or excluded root for $name / $label." }
                $ancestor = $ancestor.Parent
            }
            $base = $dir.FullName.TrimEnd('\') + '\'
            $stack = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
            $stack.Push($dir)
            while ($stack.Count) {
                $folder = $stack.Pop()
                foreach ($f in (Get-ChildItem -LiteralPath $folder.FullName -Force)) {
                    if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($f.Attributes -band [IO.FileAttributes]::System) -or ($f.Attributes -band [IO.FileAttributes]::Hidden)) { continue }
                    if ($f.PSIsContainer) {
                        if ($ExcludedDirs -notcontains $f.Name -and !$f.Name.StartsWith('.')) { $stack.Push($f) }
                        continue
                    }
                    if ($Extensions -notcontains $f.Extension.ToLowerInvariant() -or $f.Name -match '(?i)(^\.|password|credential|secret|token|keystore|private[_-]?key|(^|[._-])auth([._-]|$))') { continue }
                    if ($f.Length -gt $MaxFile -or $f.Length -eq 0) { $skipped++; continue }
                    $relative = $label + '/' + $f.FullName.Substring($base.Length).Replace('\','/')
                    if ($relative.Length -gt 400) { $skipped++; continue }
                    $bytes = [IO.File]::ReadAllBytes($f.FullName)
                    if ($bytes.Length -gt $MaxFile -or $bytes.Length -eq 0) { $skipped++; continue }
                    $hash = Hash-Bytes $bytes
                    if (!$unique.ContainsKey($hash)) {
                        $total += $bytes.Length
                        if ($total -gt $MaxTotal) { throw 'Approved assets exceed 512 MB. Narrow roots or export large assets separately; existing catalog preserved.' }
                        if (!$ValidateOnly) {
                            $blobPath = Join-Path $script:Stage $hash
                            [IO.File]::WriteAllBytes($blobPath,$bytes)
                        }
                        $unique[$hash] = $true
                    }
                    $count++
                    if ($count -gt $MaxItems) { throw 'Approved roots exceed 20,000 assets; existing catalog preserved.' }
                    $entries.Add([ordered]@{path=$relative;name=$f.Name;hash=$hash;size=$bytes.Length;extension=$f.Extension.ToLowerInvariant();modified=$f.LastWriteTimeUtc.ToString('o')})
                }
            }
        }
        $sorted = @($entries | Sort-Object path)
        $mods.Add([ordered]@{name=$name;files=$sorted;skipped=$skipped})
        Write-Host "$name : $($entries.Count) eligible assets; $skipped skipped (empty, oversized or long path)."
    }
    $catalog = [ordered]@{schema=1;format='lakeglass-pc-assets';mods=@($mods.ToArray())}
    $encoded = $catalog | ConvertTo-Json -Depth 12 -Compress
    if ($Utf8.GetByteCount($encoded) -gt 8MB) { throw 'Catalog exceeds 8 MB; narrow approved roots.' }
    $catalog['revision'] = Hash-Bytes ($Utf8.GetBytes($encoded))
    return $catalog
}
function Publish-Inventory($Catalog) {
    Assert-PrivateRepo
    # Clone and write Git objects only in the dedicated publisher repository.
    if (!(Test-Path -LiteralPath (Join-Path $Repo '.git') -PathType Container)) {
        if (Test-Path -LiteralPath $Repo) { throw 'Publisher directory exists without its own Git repository. Refusing to use it.' }
        Git @('clone','--no-checkout','--no-tags',$Url,$Repo) | Out-Null
    }
    $repoItem = Get-Item -LiteralPath $Repo -Force
    if ($repoItem.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Publisher repo is a linked directory.' }
    $origin = (Git @('-C',$Repo,'remote','get-url','origin') | Out-String).Trim()
    if ($origin -ne $Url) { throw 'Unexpected publisher repo origin; stopped.' }
    $env:GIT_INDEX_FILE = Join-Path $script:Stage 'publisher-index'
    for ($attempt=1; $attempt -le 3; $attempt++) {
        Git @('-C',$Repo,'fetch','--quiet','origin','main') | Out-Null
        $parent = (Git @('-C',$Repo,'rev-parse','origin/main') | Out-String).Trim()
        $catalogExists = Git @('-C',$Repo,'ls-tree','-r','--name-only',$parent,'--','pc-assets/catalog.json')
        if ($catalogExists) {
            $existing = Git @('-C',$Repo,'show',"${parent}:pc-assets/catalog.json")
            try { $old = ($existing -join "`n") | ConvertFrom-Json } catch { throw 'Existing PC catalog is invalid; refusing to replace it.' }
            if ($old.format -ne 'lakeglass-pc-assets' -or $old.schema -ne 1) { throw 'Unknown existing PC catalog.' }
            if ($old.revision -eq $Catalog.revision) { Write-Host 'PC assets already up to date.'; return }
        }
        $Catalog['updatedAt'] = [DateTime]::UtcNow.ToString('o')
        $catalogPath = Join-Path $script:Stage 'catalog.json'
        [IO.File]::WriteAllText($catalogPath,($Catalog | ConvertTo-Json -Depth 12 -Compress),$Utf8)
        Git @('-C',$Repo,'read-tree',$parent) | Out-Null
        # Only our own managed catalog namespace is changed; workspace.json is untouched.
        $records = [Collections.Generic.List[string]]::new()
        $known = @{}
        foreach ($line in (Git @('-C',$Repo,'ls-files','--stage','--','pc-assets/'))) {
            if ($line -match '^100644 ([0-9a-f]{40}) 0\t(pc-assets/(catalog\.json|files/[0-9a-f]{64}))$') {
                $known[$Matches[2]] = $Matches[1]
                $records.Add("0 0000000000000000000000000000000000000000`t$($Matches[2])")
            } else { throw 'Unexpected file in managed PC asset namespace; stopped.' }
        }
        foreach ($file in (Get-ChildItem -LiteralPath $script:Stage -File)) {
            if ($file.Name -notmatch '^[0-9a-f]{64}$') { continue }
            $relative = 'pc-assets/files/' + $file.Name
            if ($known.ContainsKey($relative)) { $object = $known[$relative] }
            else { $object = (Git @('-C',$Repo,'hash-object','-w','--no-filters','--',$file.FullName) | Out-String).Trim() }
            $records.Add("100644 $object`t$relative")
        }
        $object = (Git @('-C',$Repo,'hash-object','-w','--no-filters','--',$catalogPath) | Out-String).Trim()
        $records.Add("100644 $object`tpc-assets/catalog.json")
        $records | & $script:GitExe -C $Repo update-index --index-info
        if ($LASTEXITCODE -ne 0) { throw 'Could not stage PC asset catalog.' }
        $tree = (Git @('-C',$Repo,'write-tree') | Out-String).Trim()
        $commit = (Git @('-C',$Repo,'-c','user.name=Lakeglass Studio PC','-c','user.email=lakeglass-studio-pc@users.noreply.github.com','-c','commit.gpgsign=false','commit-tree',$tree,'-p',$parent,'-m','Update approved PC design assets') | Out-String).Trim()
        Assert-PrivateRepo
        $previousPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            & $script:GitExe -C $Repo push --quiet origin "${commit}:refs/heads/main"
            $pushExit = $LASTEXITCODE
        } finally { $ErrorActionPreference = $previousPreference }
        if ($pushExit -eq 0) { Write-Host 'Private PC asset catalog published.'; return }
        Start-Sleep -Seconds 3
    }
    throw 'Concurrent update or GitHub push rejected; next scheduled run will retry.'
}
$mutex = $null
$locked = $false
$script:Stage = $null
$exitCode = 0
try {
    New-Item -ItemType Directory -Path $Root -Force | Out-Null
    if ((Get-Item -LiteralPath $Root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Sync directory is linked; stopped.' }
    $mutex = [Threading.Mutex]::new($false,'Local\LakeglassStudioPCAssetPublisher')
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { Write-Host 'Another PC asset scan is already running.'; exit 0 }
    if (!$ValidateOnly) {
        $g = Get-Command git.exe -ErrorAction SilentlyContinue
        if (!$g) { throw 'Git for Windows is required.' }
        $script:GitExe = $g.Source
        if ($SyncOnce) { $env:GIT_TERMINAL_PROMPT='0'; $env:GCM_INTERACTIVE='never' }
        $script:Stage = Join-Path $Root ('pc-stage-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $script:Stage | Out-Null
    }
    $catalog = Read-Inventory
    if ($ValidateOnly) { Write-Host 'Validation only: no assets uploaded and no scheduled task created.' }
    else {
        Publish-Inventory $catalog
        if (!$SyncOnce) {
            if ($PSCommandPath -ne $Installed) { Copy-Item -LiteralPath $PSCommandPath -Destination $Installed -Force }
            $command = 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $Installed + '" -SyncOnce'
            & schtasks.exe /Create /SC MINUTE /MO 5 /TN 'Lakeglass Studio PC Assets' /TR $command /IT /F
            if ($LASTEXITCODE -ne 0) { throw 'Asset publisher scheduled task could not be created.' }
            Write-Host 'Setup complete. Approved PC assets update every five minutes while signed in. Existing Studio-to-PC sync is unchanged.'
        }
        Add-Content -LiteralPath $Log -Value "$(Get-Date -Format o) OK"
    }
} catch {
    $message = $_.Exception.Message
    if (!$ValidateOnly -and (Test-Path -LiteralPath $Root)) { Add-Content -LiteralPath $Log -Value "$(Get-Date -Format o) ERROR $message" }
    Write-Host "ERROR: $message"
    $exitCode = 1
} finally {
    Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
    if ($script:Stage -and (Test-Path -LiteralPath $script:Stage)) { Remove-Item -LiteralPath $script:Stage -Recurse -Force -ErrorAction SilentlyContinue }
    if ($locked) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
}
exit $exitCode
