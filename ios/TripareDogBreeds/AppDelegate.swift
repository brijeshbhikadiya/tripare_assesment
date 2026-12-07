import SDWebImage
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // FastImage decodes through SDWebImage's shared cache, whose in-memory tier is unbounded by default.
    // Scrolling all 283 rows pinned ~270 decoded 200×200 thumbnails (~41 MB of MALLOC_LARGE).
    // The disk tiers (SDWebImage's + our own LRU thumbnail cache) keep everything offline-available,
    // so the memory tier only needs the visible window plus FlashList's draw distance.
    // Cost is decoded bytes; 32 MB ≈ 200 list thumbnails or ~15 gallery `medium` images.
    SDImageCache.shared.config.maxMemoryCost = 32 * 1024 * 1024
    return true
  }
}
