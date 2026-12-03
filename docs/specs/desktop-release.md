# GitHub desktop releases

Publish a release for a tag that includes the workflow. GitHub Actions checks out the tagged commit and builds the following installer formats for both x64 and arm64. [GitHub release workflow events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#release)

| Platform | Downloads |
| --- | --- |
| macOS | DMG, PKG, ZIP |
| Windows | EXE installer |
| Linux | AppImage, DEB, RPM |

The workflow runs for stable releases and prereleases. A manual run builds the same installers and makes them available as Actions artifacts for testing. After all release builds pass, one upload job attaches the installers to the release that started the workflow. A rerun preserves existing completed uploads and attaches missing files. The workflow needs a mutable release because GitHub locks assets on immutable releases at publication. [GitHub release management](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

## Build and upload

Each platform and architecture builds on the corresponding native runner. Reuse the repository's dependency setup, `build:web`, and the Electron packaging script's renderer staging step. Pass explicit targets and `--publish never` to Electron Builder. Verify that the packaged app archive contains `web/index.html` and that each expected installer exists before transferring artifacts to the upload job. Filenames include the application version from the checked-out source and the target architecture. [Electron Builder v26 CLI](https://www.electron.build/v26/docs/cli/)

These fork builds use local signing defaults without upstream signing credentials or notarization. The macOS installers are unnotarized and Windows installers are unsigned, so operating systems may show trust prompts. The build jobs use read-only repository access. The upload job alone has permission to write release assets, verifies the release ID against the event, and takes only the installer files from this workflow run.

## Design decision

Both candidates recommended native runners and a single upload job to collect a complete release. The review favored exposing a renderer preparation mode and calling Electron Builder with explicit targets. That lets CI build all three Linux formats together while preserving the local build commands. The implementation also adopts the first candidate's retry behavior and validates the release ID before upload.
