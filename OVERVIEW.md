# Host Sidebar

Browse and filter workspaces by connected PC (host) on mobile, web, and desktop with a pinned top host tab bar and collapsible per-host sections.

## How it works

1. Open Settings > Sidebar > Sidebar view and choose **By PC**, or tap the **PC sidebar** icon in the sidebar footer to toggle between the default sidebar and the host-grouped sidebar.
2. Tap a PC tab at the top to list only that PC's workspaces by folder. Tabs show a connection dot and the number of workspaces that need attention or are running.
3. **All** lists every PC, then its folders, then its workspaces. Tap a PC or folder name to collapse or expand it. Collapsed folders still show how many workspaces need attention or are running.
4. **Needs attention** gathers workspaces waiting for input, review, or error handling from every PC.
5. Long-press a workspace to pin, rename, or archive it.
6. Online PCs come first and disconnected PCs are collapsed. Workspaces idle for more than 7 days fold under **Older** in their folder, unless pinned.
7. The interface follows the app language and supports English and Korean.
8. Text follows the interface size in Settings > Appearance.

## Data and limits

- Reads configured host summaries, workspaces, and projects from Paseo client state across all connected hosts without running a background server process.
- Saves selected host tab, and collapsed host/project states locally per device (`scope: "device"`), so mobile and desktop keep independent view preferences.
