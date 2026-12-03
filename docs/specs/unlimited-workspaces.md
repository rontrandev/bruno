# Unlimited Workspaces

Bruno's pricing lists unlimited workspaces for Pro, Ultimate, and Enterprise. This fork already supports uncapped local workspaces and has no tier entitlement service. Retain that behavior and make it an executable regression contract. [Bruno pricing](https://www.usebruno.com/pricing)

## Design

The title bar and other workspace entry points use `useCreateWorkspace` or `CreateWorkspace`. Inline naming creates a transient Redux record until confirmation. Both creation paths send `renderer:create-workspace` to persist a `workspace.yml` and register the workspace. `LastOpenedWorkspaces` stores the open paths, and `resolveLastOpenedWorkspacePaths` validates them during startup. The workspace switcher reads the restored Redux state.

Keep those ownership boundaries and use the production creation and startup paths for coverage. A new capability flag or numeric setting would introduce a second policy owner for behavior that already works across these paths.

## Acceptance

- Use the title bar to create at least three distinct custom workspaces alongside the default workspace in an isolated Electron test profile.
- Verify that every custom workspace has a `workspace.yml` with its chosen name.
- Restart the application with the same profile and switch to each created workspace through the title bar. Verify the active workspace name after each switch.
- Reuse the existing Playwright workspace page helpers and fixture patterns. Run the targeted workspace test and report any environment blocker.
