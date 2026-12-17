// "Add to Are.na" in Finder's right-click menu (top level, not under Quick Actions).
// A Finder Sync extension can't talk to the Electron app directly (it's sandboxed), so it posts a
// distributed notification carrying the selected paths, one per line; main.js listens for it
// (systemPreferences.subscribeNotification) and opens the panel with them.

import Cocoa
import FinderSync

let ADD_NOTIFICATION = Notification.Name("na.are.desktop.add")

class FinderSync: FIFinderSync {
  override init() {
    super.init()
    // watch everything, so the item shows up in every folder
    FIFinderSyncController.default().directoryURLs = [URL(fileURLWithPath: "/")]
  }

  override func menu(for menuKind: FIMenuKind) -> NSMenu? {
    guard menuKind == .contextualMenuForItems else { return nil }
    let menu = NSMenu(title: "")
    let item = NSMenuItem(title: "Add to Are.na", action: #selector(add(_:)), keyEquivalent: "")
    if let url = Bundle.main.url(forResource: "arena", withExtension: "png"), let img = NSImage(contentsOf: url) {
      img.size = NSSize(width: 16, height: 16)
      item.image = img
    }
    menu.addItem(item)
    return menu
  }

  @objc func add(_ sender: AnyObject?) {
    let urls = FIFinderSyncController.default().selectedItemURLs() ?? []
    guard !urls.isEmpty else { return }
    DistributedNotificationCenter.default().postNotificationName(
      ADD_NOTIFICATION, object: urls.map { $0.path }.joined(separator: "\n"), userInfo: nil, deliverImmediately: true)
  }
}
