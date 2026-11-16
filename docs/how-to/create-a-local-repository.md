# Create or add a local repository

Use this guide to start a new local repository in Lore Desktop, or to add a Lore repository that's already on your disk. A local repository lives only on your computer. It doesn't need a [Lore](../glossary.md#lore) server or a sign-in. To clone a repository from a Lore server instead, you need a remote — see [Workflows in Lore Desktop](../explanation/workflows-in-lore-desktop.md).

For Lore repositories in general, see the [Lore documentation](https://epicgames.github.io/lore/).

## Before you start

- Install Lore Desktop.
- Decide where the repository goes on disk, for example `D:\Projects` for a project named `my-project`.

## Steps

### Create a new local repository

1. **Open the New Repository dialog.** Start Lore Desktop. It opens the **Repositories** page, which shows **Get started** when you have no repositories yet. Click **Create a new local repository**. If the page already lists repositories, click **New Repository** instead.
2. **Keep the local-only server.** In the **New Repository** dialog, leave **Server** set to **No server - local only**. **Organization** is unavailable and shows "Not applicable".
3. **Name the repository.** In **Repository name**, enter a name, for example `my-project`.

   The name can contain only letters, numbers, dots, underscores, and hyphens, up to 65 characters. Any other character shows "Only letters, numbers, dots, underscores, and hyphens are allowed", and **Create** stays unavailable.

4. **Choose the location.** **Location on disk** shows a default folder. Replace it with the folder that should hold the repository, or click **Browse** to pick it, for example `D:\Projects`.

   The app creates the repository in a folder named after the repository, inside **Location on disk**. With `D:\Projects` and the name `my-project`, the app creates the repository in `D:\Projects\my-project`.

5. **Create the repository.** Click **Create**. The dialog closes and "Creating repository" appears while the app works. If creation fails, an alert banner appears with the reason.
6. **Open it.** When the repository appears in the list, select its name.

### Add an existing local repository

Use this procedure for a folder that's already a Lore repository.

1. **Start the import.** On the **Repositories** page, click **Add an existing local repository**. If the page already lists repositories, click the arrow next to **New Repository**, then select **Import a repository**.
2. **Pick the root folder.** In the folder picker, select the repository's root folder. That's the folder that contains the `.lore` or `.urc` folder, such as `D:\Projects\my-project` — not the `.lore` folder itself.

   While the app reads the repository, "Loading repository..." or "Importing repository" appears. If the folder isn't a Lore repository, the app shows "Select a Lore project folder to begin" on the **Get started** page, or the **Error with selected folder** dialog after **Import a repository**. If you select a UEFN (Unreal Editor for Fortnite) project, the **UEFN projects can't be opened yet** dialog appears.

3. **Open it.** When the repository appears in the list, select its name.

## Result

The repository opens in the **File Browser** tab, with **Revisions** and **Branches** next to it.

## See also

- [Workflows in Lore Desktop](../explanation/workflows-in-lore-desktop.md)
- [Commit changes](commit-changes.md)
