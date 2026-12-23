import UIKit
import Capacitor

/// Keeps the screen on during round mode (David, 2026-12-23). iOS refuses the web's own screen lock (navigator.wakeLock)
/// inside native apps (seen on David's phone: ok=0 no=1), so the app switches the phone's Auto-Lock off itself.
/// JavaScript: Capacitor.Plugins.KeddieAwake.set({ on }) answers { on } with what is really set.
/// dcapp.js decides when (Settings > Round mode > Keep screen on) and lets go again; iOS ignores it while the app is in the background.
@objc(KeddieAwakePlugin)
public class KeddieAwakePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieAwakePlugin"
    public let jsName = "KeddieAwake"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve(["on": UIApplication.shared.isIdleTimerDisabled])
        }
    }
}
