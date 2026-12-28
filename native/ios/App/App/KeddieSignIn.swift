import UIKit
import AuthenticationServices
import CryptoKit
import Capacitor

/// Sign in with Apple and Google (accounts, step 1, 2026-12-28). account.js sends the answer to Supabase, which checks it and opens the account.
/// JavaScript:
///   Capacitor.Plugins.KeddieSignIn.apple() -> { idToken, nonce, name }   name only comes the very first time, later it is ""
///   Capacitor.Plugins.KeddieSignIn.google({ clientId }) -> { idToken, accessToken, nonce }
/// Rejects with the code "cancelled", "busy" or "failed".
/// Google runs in Apple's own sign-in window (ASWebAuthenticationSession), so no Google package is needed. It is the flow Google describes for
/// iPhone apps: a one-time code that only this app can exchange (PKCE), no secret in the app.
/// "nonce" = a random word made for this one sign-in. Only its fingerprint is inside the idToken, so a stolen idToken can't be used again.
@objc(KeddieSignInPlugin)
public class KeddieSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieSignInPlugin"
    public let jsName = "KeddieSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "apple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "google", returnType: CAPPluginReturnPromise)
    ]

    // Used on the main thread only. One sign-in at a time
    private var waiting: CAPPluginCall?
    private var nonce = ""
    private var webSession: ASWebAuthenticationSession?

    @objc func apple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.begin(call) else { return }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = Self.fingerprint(self.nonce).map { String(format: "%02x", $0) }.joined()
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    @objc func google(_ call: CAPPluginCall) {
        let ending = ".apps.googleusercontent.com"
        guard let client = call.getString("clientId"), client.hasSuffix(ending) else {
            call.reject("No client ID", "failed")
            return
        }
        DispatchQueue.main.async {
            guard self.begin(call) else { return }
            let scheme = "com.googleusercontent.apps." + client.dropLast(ending.count)
            let back = scheme + ":/oauth2redirect"
            let verifier = Self.random(), state = Self.random()
            var address = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
            address.queryItems = [
                URLQueryItem(name: "client_id", value: client),
                URLQueryItem(name: "redirect_uri", value: back),
                URLQueryItem(name: "response_type", value: "code"),
                URLQueryItem(name: "scope", value: "openid email profile"),
                URLQueryItem(name: "code_challenge", value: Self.base64url(Self.fingerprint(verifier))),
                URLQueryItem(name: "code_challenge_method", value: "S256"),
                URLQueryItem(name: "state", value: state),
                URLQueryItem(name: "nonce", value: Self.fingerprint(self.nonce).map { String(format: "%02x", $0) }.joined()),
                URLQueryItem(name: "prompt", value: "select_account")
            ]
            let session = ASWebAuthenticationSession(url: address.url!, callbackURLScheme: scheme) { url, error in
                DispatchQueue.main.async {
                    self.webSession = nil
                    if let error = error {
                        let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                        self.fail(error.localizedDescription, cancelled ? "cancelled" : "failed")
                        return
                    }
                    let items = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                    let value = { (name: String) in items.first(where: { $0.name == name })?.value }
                    guard value("state") == state, let code = value("code") else {
                        let why = value("error") ?? "No code in the answer"
                        self.fail(why, why == "access_denied" ? "cancelled" : "failed")
                        return
                    }
                    self.exchange(["client_id": client, "redirect_uri": back, "grant_type": "authorization_code", "code": code, "code_verifier": verifier])
                }
            }
            session.presentationContextProvider = self
            self.webSession = session
            if !session.start() {
                self.webSession = nil
                self.fail("The sign-in window didn't open", "failed")
            }
        }
    }

    /// Turns Google's one-time code into the idToken.
    private func exchange(_ fields: [String: String]) {
        var form = URLComponents()
        form.queryItems = fields.map { URLQueryItem(name: $0.key, value: $0.value) }
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!, timeoutInterval: 20)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        // a "+" would arrive as a space in a form
        request.httpBody = form.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)
        URLSession.shared.dataTask(with: request) { data, _, error in
            let answer = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
            DispatchQueue.main.async {
                guard let token = answer?["id_token"] as? String else {
                    self.fail(error?.localizedDescription ?? (answer?["error"] as? String) ?? "No answer from Google", "failed")
                    return
                }
                self.finish(["idToken": token, "accessToken": answer?["access_token"] as? String ?? "", "nonce": self.nonce])
            }
        }.resume()
    }

    private func begin(_ call: CAPPluginCall) -> Bool {
        if waiting != nil {
            call.reject("A sign-in is already open", "busy")
            return false
        }
        waiting = call
        nonce = Self.random()
        return true
    }

    private func finish(_ answer: [String: Any]) {
        waiting?.resolve(answer)
        waiting = nil
    }

    private func fail(_ text: String, _ code: String) {
        waiting?.reject(text, code)
        waiting = nil
    }

    private static func random() -> String {
        base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
    }

    private static func fingerprint(_ text: String) -> Data {
        Data(SHA256.hash(data: Data(text.utf8)))
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

extension KeddieSignInPlugin: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let person = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = person.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
            fail("No token in Apple's answer", "failed")
            return
        }
        let name = [person.fullName?.givenName, person.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
        finish(["idToken": token, "nonce": nonce, "name": name])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        fail(error.localizedDescription, cancelled ? "cancelled" : "failed")
    }
}

extension KeddieSignInPlugin: ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
