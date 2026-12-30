import UIKit
import Capacitor

/// Apple's own Liquid Glass for the tab bar and the floating switcher (David, 2026-12-28, W435). iOS 26 or newer: the app registers this plugin
/// only there, so on older phones, and while Settings > Features > "Liquid Glass bars" is off, the screens draw their own bars as before.
/// The bars lie over the web view. dcapp.js decides everything: where they are, what they show and when they have to go
/// (sheets, questions, keyboard, other screens). A pick comes back as the event "pick" and the screens do the switching.
/// Both bars are Apple's segmented control on glass: it is one of the two controls that bring the lens under the finger (the other is UITabBar,
/// which can't be given our size and place). Nothing here uses private parts of iOS.
/// JavaScript: show({ state, images }), hide(), remove(); event "pick" { bar, id, tap }.
@available(iOS 26.0, *)
@objc(KeddieBarsPlugin)
public class KeddieBarsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieBarsPlugin"
    public let jsName = "KeddieBars"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]
    private var layer: KeddieBarsLayer?

    @objc func show(_ call: CAPPluginCall) {
        guard let text = call.getString("state"),
              let state = try? JSONDecoder().decode(KeddieBarsState.self, from: Data(text.utf8)) else {
            return call.reject("Nothing to show")
        }
        let images = call.getObject("images") ?? [:]
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let web = self.bridge?.webView else { return call.reject("No screen") }
            let layer = self.layer ?? KeddieBarsLayer(frame: web.bounds)
            if self.layer == nil {
                layer.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                layer.onPick = { [weak self] bar, id, tap in
                    self?.notifyListeners("pick", data: ["bar": bar, "id": id, "tap": tap])
                }
                web.addSubview(layer)
                self.layer = layer
            }
            for (id, value) in images {
                if let base64 = value as? String, let data = Data(base64Encoded: base64), let image = UIImage(data: data, scale: 3) {
                    layer.images[id] = image.withRenderingMode(.alwaysOriginal)
                }
            }
            layer.show(state)
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.layer?.isHidden = true
            call.resolve()
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.layer?.removeFromSuperview()
            self?.layer = nil
            call.resolve()
        }
    }
}

struct KeddieBarsState: Decodable {
    struct Item: Decodable, Equatable { let id: String; let label: String; let off: String; let on: String }
    struct Bar: Decodable {
        let id: String; let x: Double; let y: Double; let w: Double; let h: Double
        let visible: Bool; let selected: Int; let items: [Item]
        var frame: CGRect { CGRect(x: x, y: y, width: w, height: h) }
    }
    struct Circle: Decodable {
        let id: String; let label: String; let x: Double; let y: Double; let w: Double; let h: Double
        let visible: Bool; let pic: String
        var frame: CGRect { CGRect(x: x, y: y, width: w, height: h) }
    }
    let dark: Bool; let bars: [Bar]; let circles: [Circle]
}

/// Holds the bars. Touches beside them go through to the web view.
@available(iOS 26.0, *)
final class KeddieBarsLayer: UIView {
    var images: [String: UIImage] = [:]
    var onPick: ((String, String, Bool) -> Void)?
    private var bars: [String: KeddieGlassBar] = [:]
    private var circles: [String: KeddieGlassCircle] = [:]
    private var moving = 0  // animations still running

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self ? nil : hit
    }

    func show(_ state: KeddieBarsState) {
        // Coming back from a sheet or another screen: everything is in place at once. While it shows, folding is animated like the web bar's
        // (not on the way to a tab with other words: those must be right at once)
        let moves = !isHidden && !bars.isEmpty && !UIAccessibility.isReduceMotionEnabled
            && state.bars.allSatisfy { part in bars[part.id].map { $0.has(part) } ?? true }
        isHidden = false
        overrideUserInterfaceStyle = state.dark ? .dark : .light
        for (id, bar) in bars where !state.bars.contains(where: { $0.id == id }) { bar.removeFromSuperview(); bars[id] = nil }
        for (id, circle) in circles where !state.circles.contains(where: { $0.id == id }) { circle.removeFromSuperview(); circles[id] = nil }
        var changes: [() -> Void] = []
        // W401 (David, 2026-12-30: "the folding away animation is gone"): a bar that folds away shrinks into the round button, like the web bar
        let button = state.circles.first { $0.id == "fold" }?.frame
        let unfolds = state.bars.contains { part in part.visible && bars[part.id]?.folded == true }
        for part in state.bars {
            let known = bars[part.id], bar = known ?? KeddieGlassBar(frame: part.frame)
            if known == nil {
                bar.onPick = { [weak self] id, tap in self?.onPick?(part.id, id, tap) }
                addSubview(bar)
                bars[part.id] = bar
            }
            bar.fill(part, images: images, later: moves || moving > 0)
            let place = {
                bar.folded = !part.visible
                bar.frame = part.visible ? part.frame : button ?? part.frame
                bar.setGlass(part.visible, dark: state.dark, folding: moves)
                bar.layoutIfNeeded()
            }
            if known == nil { UIView.performWithoutAnimation(place) } else { changes.append(place) }
        }
        for part in state.circles {
            let known = circles[part.id], circle = known ?? KeddieGlassCircle(frame: part.frame)
            if known == nil {
                circle.onTap = { [weak self] in self?.onPick?(part.id, part.id, true) }
                addSubview(circle)
                circles[part.id] = circle
            }
            circle.fill(part, image: images[part.pic])
            let place = { circle.frame = part.frame; circle.setGlass(part.visible, dark: state.dark); circle.layoutIfNeeded() }
            if known == nil { UIView.performWithoutAnimation(place) } else { changes.append(place) }
        }
        let all = { changes.forEach { $0() } }
        if moves {
            moving += 1
            let done: (Bool) -> Void = { [weak self] _ in
                guard let self = self else { return }
                self.moving -= 1
                if self.moving == 0 { self.bars.values.forEach { $0.settle() } }
            }
            // W403 (David, 2026-12-31: "the expanding feels still quite immediate"): a spring covers most of the way in its first moment, which suits
            // folding away. Unfolding starts and ends gently instead
            if unfolds {
                UIView.animate(withDuration: 0.42, delay: 0, options: [.allowUserInteraction, .beginFromCurrentState, .curveEaseInOut],
                               animations: all, completion: done)
            } else {
                UIView.animate(withDuration: 0.38, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0,
                               options: [.allowUserInteraction, .beginFromCurrentState], animations: all, completion: done)
            }
        } else {
            UIView.performWithoutAnimation {
                all()
                bars.values.forEach { $0.settle() }
            }
        }
    }
}

/// A capsule of glass. It comes and goes by its effect: Apple's glass doesn't draw properly while it is half see-through.
@available(iOS 26.0, *)
class KeddieGlass: UIView {
    /// With its own timing inside the fold animation
    static let apart: UIView.AnimationOptions = [.allowUserInteraction, .beginFromCurrentState, .overrideInheritedDuration, .overrideInheritedCurve, .overrideInheritedOptions]
    let glass = UIVisualEffectView(effect: nil)
    private var look: String?

    override init(frame: CGRect) {
        super.init(frame: frame)
        addSubview(glass)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        glass.frame = bounds
        glass.cornerConfiguration = .capsule()
    }

    /// `folding`: the words go first and come last, and the glass stays until the bar has almost shrunk into the button
    func setGlass(_ visible: Bool, dark: Bool, folding: Bool = false) {
        isUserInteractionEnabled = visible
        accessibilityElementsHidden = !visible
        let words = { for view in self.glass.contentView.subviews { view.alpha = visible ? 1 : 0 } }
        if folding {
            UIView.animate(withDuration: visible ? 0.2 : 0.16, delay: visible ? 0.2 : 0, options: KeddieGlass.apart, animations: words, completion: nil)
        } else {
            words()
        }
        let next = visible ? (dark ? "dark" : "light") : "none"
        guard next != look else { return }
        look = next
        guard visible else {
            let gone = { self.glass.effect = nil }
            if folding {
                UIView.animate(withDuration: 0.16, delay: 0.18, options: KeddieGlass.apart, animations: gone, completion: nil)
            } else {
                gone()
            }
            return
        }
        let effect = UIGlassEffect(style: .regular)
        effect.isInteractive = true
        if dark { effect.tintColor = UIColor(red: 28 / 255, green: 23 / 255, blue: 20 / 255, alpha: 0.7) }
        // Growing out of the round button: the glass is there from the start. Fading in meanwhile, it was only seen at nearly full width (W403)
        if folding { UIView.performWithoutAnimation { glass.effect = effect } } else { glass.effect = effect }
    }
}

@available(iOS 26.0, *)
final class KeddieGlassBar: KeddieGlass {
    var onPick: ((String, Bool) -> Void)?
    private let segments = KeddieSegments(frame: .zero)
    private var items: [KeddieBarsState.Item] = []
    private var waiting: (() -> Void)?
    /// Folded away: the words keep the width they had, because Apple's control misplaces pictures while it changes its size
    var folded = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        glass.contentView.addSubview(segments)
        segments.onPick = { [weak self] index, tap in
            guard let self = self, self.items.indices.contains(index) else { return }
            self.onPick?(self.items[index].id, tap)
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        if folded && segments.frame.width > 0 { return }
        segments.frame = bounds.insetBy(dx: 2, dy: 2)
    }

    /// The same parts as now, whatever they look like
    func has(_ bar: KeddieBarsState.Bar) -> Bool { bar.items.map(\.id) == items.map(\.id) }

    /// Apple's control puts a picture that changes while the bar changes its size in the wrong place, until the animation ends
    /// (David's recording, 2026-12-28). So new pictures wait for that when `later`; what is selected doesn't.
    func fill(_ bar: KeddieBarsState.Bar, images: [String: UIImage], later: Bool) {
        waiting = nil
        if bar.items != items {
            let change = { [weak self] in
                guard let self = self else { return }
                self.items = bar.items
                self.segments.pictures = bar.items.map { item in
                    let off = images[item.off] ?? UIImage(), on = images[item.on] ?? UIImage()
                    off.accessibilityLabel = item.label
                    on.accessibilityLabel = item.label
                    return (off: off, on: on)
                }
            }
            if later && has(bar) { waiting = change } else { change() }
        }
        segments.select(bar.selected)
    }

    func settle() {
        guard let change = waiting else { return }
        waiting = nil
        UIView.performWithoutAnimation {
            change()
            segments.setNeedsLayout()
            segments.layoutIfNeeded()
        }
    }
}

@available(iOS 26.0, *)
final class KeddieGlassCircle: KeddieGlass {
    var onTap: (() -> Void)?
    private let button = UIButton(type: .custom)

    override init(frame: CGRect) {
        super.init(frame: frame)
        glass.contentView.addSubview(button)
        button.addAction(UIAction { [weak self] _ in self?.onTap?() }, for: .touchUpInside)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        button.frame = bounds
    }

    func fill(_ circle: KeddieBarsState.Circle, image: UIImage?) {
        button.setImage(image, for: .normal)
        button.accessibilityLabel = circle.label
    }
}

/// Apple's segmented control behaving like its tab bar: the lens comes under the finger at the first touch and follows it, the pick counts when the
/// finger lifts. By itself the control only does that when the touch starts on the selected part.
@available(iOS 26.0, *)
final class KeddieSegments: UISegmentedControl {
    var onPick: ((Int, Bool) -> Void)?
    var pictures: [(off: UIImage, on: UIImage)] = [] {
        didSet {
            if numberOfSegments != pictures.count {
                removeAllSegments()
                for (index, picture) in pictures.enumerated() { insertSegment(with: picture.off, at: index, animated: false) }
            }
            drawn = []
            draw()
        }
    }
    private var before: Int?        // the selected part while a finger is down
    private var start = CGPoint.zero
    private var slid = false
    private var drawn: [Bool] = []  // which parts show their selected picture

    override init(frame: CGRect) {
        super.init(frame: frame)
        selectedSegmentTintColor = UIColor { $0.userInterfaceStyle == .dark
            ? UIColor(white: 1, alpha: 0.1) : UIColor(red: 28 / 255, green: 23 / 255, blue: 20 / 255, alpha: 0.08) }
        addTarget(self, action: #selector(changedWithoutTouch), for: .valueChanged)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    /// From the screens. Left alone while a finger is on the bar.
    func select(_ index: Int) {
        guard before == nil else { return }
        let next = pictures.indices.contains(index) ? index : UISegmentedControl.noSegment
        if selectedSegmentIndex != next { selectedSegmentIndex = next }
        draw()
    }

    private func draw() {
        let now = pictures.indices.map { $0 == selectedSegmentIndex }
        guard now != drawn else { return }
        for index in pictures.indices where !drawn.indices.contains(index) || drawn[index] != now[index] {
            setImage(now[index] ? pictures[index].on : pictures[index].off, forSegmentAt: index)
        }
        drawn = now
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        // The control's own grey plate and divider lines: the glass behind it is the plate
        for case let plate as UIImageView in subviews { plate.alpha = 0 }
    }

    private func follow(_ touch: UITouch) {
        guard !pictures.isEmpty, bounds.width > 0 else { return }
        let index = min(max(Int(touch.location(in: self).x / (bounds.width / CGFloat(pictures.count))), 0), pictures.count - 1)
        if selectedSegmentIndex != index { selectedSegmentIndex = index }
        draw()
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        if let touch = touches.first {
            before = selectedSegmentIndex
            start = touch.location(in: self)
            slid = false
            follow(touch)
        }
        super.touchesBegan(touches, with: event)
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        if let touch = touches.first {
            if abs(touch.location(in: self).x - start.x) > 8 { slid = true }
            if slid { follow(touch) }
        }
        super.touchesMoved(touches, with: event)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        let picked = selectedSegmentIndex, was = before
        super.touchesEnded(touches, with: event)
        if selectedSegmentIndex != picked { selectedSegmentIndex = picked }
        before = nil
        draw()
        if picked != was || !slid { onPick?(picked, !slid) }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
        super.touchesCancelled(touches, with: event)
        if let was = before { selectedSegmentIndex = was }
        before = nil
        draw()
    }

    /// VoiceOver and other ways that don't touch the bar
    @objc private func changedWithoutTouch() {
        guard before == nil else { return }
        draw()
        onPick?(selectedSegmentIndex, false)
    }
}
