# Windows releases

The first release targets Windows 11 x64. The version is `0.1.0-alpha.1`. The installer is unsigned. Windows 10, Windows ARM64, Linux and macOS desktop packages need separate acceptance.

## Build a candidate

1. Set the same version in `apps/desktop/package.json` and `deploy/release.json`. Add `docs/releases/<version>.md` and update `releaseNotesFile` in the desktop package.
2. Push to `main`. Wait for the selected Checks to pass.
3. Run Release on that commit. It tests both container architectures, creates the immutable image manifest, and packages Windows x64.
4. Download the Windows artifact. Verify its `SHA256SUMS`. Test that installer; do not rebuild it for publication.

A matching `v<version>` tag runs Release and creates a draft. The draft contains the `.exe`, `.exe.blockmap`, channel `.yml`, `release.json`, and `SHA256SUMS`. Release reuses Checks for the same commit. It does not launch a second Checks run.

The metadata validator checks version, installer path, size and SHA-512. It rejects missing blockmaps and unrelated installers. Alpha releases use `alpha.yml`. Stable releases use `latest.yml`.

## Accept and publish

Use an isolated Windows 11 user. Record the candidate commit, installer SHA-256 and test results.

- Install to a path with spaces. Start from the Start menu. Complete setup without developer tools.
- Verify chat, drafts, attachments, file references, Browser, Computer, takeover and Stop.
- Restart and reinstall. Confirm that data and settings remain intact.
- Verify remote reconnection and a Docker work environment.
- Upgrade a previous test version through the real updater. Confirm restart, version and retained data.
- Test interrupted downloads, invalid hashes, busy work, cancellation and installation failure.

Publish the accepted draft as a pre-release. Download its public files and verify their hashes again. Keep the unsigned warning, system requirements and data backup guidance in the release notes. Do not replace published files under the same version.

## Update flow

The packaged Windows app checks one minute after the workspace is ready, then every six hours. Settings can request a check. Web and development runs do not start the updater.

The sidebar and Settings share one state. **Update and restart** downloads the installer. The updater checks its integrity before installation. Unknown download size stays indeterminate.

Before installation, Domos saves drafts and model settings. It blocks new local work and waits for active tasks, approvals, control leases and file transfers. It then stops local services and starts the installer. The next workspace restores admission and confirms the installed version once.

**Later** hides the prompt for that version. **Cancel automatic installation** keeps the downloaded file and restores use. Normal exit does not install an update. Preparation failures retain the current app and expose Retry. Connected computers keep their own services.
