import Photos
import Capacitor

/// Puts photos taken inside keddie into the phone's photo library (David, 2026-12-27). iOS keeps a shot taken from a web file button only
/// inside the app, so dcapp.js hands every camera shot over here.
/// JavaScript: Capacitor.Plugins.KeddiePhotos.save({ data }) with the JPEG as base64. Answers { saved: true }, or rejects with the code
/// "denied" (no permission), "data" (unreadable) or "failed".
/// Asks for "add only" access: keddie can put photos in, but never see the ones that are there.
@objc(KeddiePhotosPlugin)
public class KeddiePhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddiePhotosPlugin"
    public let jsName = "KeddiePhotos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
    ]

    @objc func save(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let photo = Data(base64Encoded: text), !photo.isEmpty else {
            call.reject("No photo in the call", "data")
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("No permission to add photos", "denied")
                return
            }
            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetCreationRequest.forAsset()
                request.creationDate = Date()
                request.addResource(with: .photo, data: photo, options: nil)
            }, completionHandler: { ok, error in
                if ok {
                    call.resolve(["saved": true])
                } else {
                    call.reject(error?.localizedDescription ?? "Not saved", "failed")
                }
            })
        }
    }
}
