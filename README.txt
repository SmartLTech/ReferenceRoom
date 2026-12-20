REFERENCE ROOM v6

A local-first reference image organiser and infinite moodboard.

WHAT'S NEW IN V6
- Reliable automatic saving: board and reference metadata is saved to IndexedDB as well as localStorage. Existing v1-v5 localStorage libraries are imported automatically on first launch.
- A visible save status indicates when changes are saving, saved, or need attention.
- Improved touch navigation: one-finger canvas movement and two-finger pinch zoom/pan on touch devices. Zoom remains limited to 10%-500%.
- Tap a reference once to open its quick menu. Change image/note scale, choose one of the built-in colours, or choose any custom colour.
- The full Edit Reference dialog also includes a native custom colour picker alongside the original preset colours.

EXISTING FEATURES
- Boards for Characters, Environments, Clothing and Objects & props; create and delete boards.
- Add images by file picker, drag and drop, or clipboard paste.
- Notes, source links, colour labels and image scaling.
- Move or copy references between boards.
- Pan and zoom the infinite canvas; arrange and fit references.
- Undo and redo during the current session.
- Export/import a complete JSON library backup containing the images.
- Offline-capable PWA after the first successful online visit.

INSTALL / UPDATE
1. Extract this ZIP.
2. Upload the contents of the ReferenceBoard folder to your HTTPS web host, replacing the previous app files.
3. Open the site once while online so the service worker can install the v6 cache.
4. Close and reopen the installed app.

DATA AND PRIVACY
- Images and library data are stored locally in this browser/device. Nothing is uploaded to a server by the app.
- Existing v5 libraries remain compatible. The IndexedDB database is upgraded to add a separate durable metadata store; existing image blobs are retained.
- Use Export library backup regularly to protect your work and transfer it to another device.
- Browser storage can still be cleared by device/browser settings. A backup is strongly recommended before replacing or clearing browser data.

TOUCH NOTES
- Drag a reference with one finger.
- Drag empty canvas with one finger to pan.
- Use two fingers to pan and pinch to zoom.
- Tap a reference once for quick scale and colour controls; use Edit reference details for its title, notes and source.
