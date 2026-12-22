import UIKit
import Capacitor

/// Apple's own date wheel for the web screens (David, 2026-12-23).
/// JavaScript: Capacitor.Plugins.KeddieDatePicker.pick({ value, min, max, title }) with dates as "YYYY-MM-DD", all optional.
/// Answers { value: "YYYY-MM-DD" } on Done, or { cancelled: true } when closed any other way (Cancel, swipe down, tap outside).
/// Screens must check that the plugin exists: the web app and older installed apps don't have it.
@objc(KeddieDatePickerPlugin)
public class KeddieDatePickerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieDatePickerPlugin"
    public let jsName = "KeddieDatePicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private weak var current: KeddieDateSheet?

    @objc func pick(_ call: CAPPluginCall) {
        let value = call.getString("value"), min = call.getString("min"), max = call.getString("max")
        let title = call.getString("title") ?? ""
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let host = self.bridge?.viewController else {
                call.reject("No screen to show the date picker on")
                return
            }
            // A second tap while the sheet is up must not stack another one.
            guard self.current == nil, host.presentedViewController == nil else {
                call.resolve(["cancelled": true])
                return
            }
            host.view.endEditing(true)
            let sheet = KeddieDateSheet(title: title, value: KeddieDay.date(value), min: KeddieDay.date(min),
                                        max: KeddieDay.date(max)) { picked in
                if let picked = picked {
                    call.resolve(["value": KeddieDay.text(picked)])
                } else {
                    call.resolve(["cancelled": true])
                }
            }
            self.current = sheet
            host.present(sheet, animated: true)
        }
    }
}

/// "YYYY-MM-DD" to a day in the phone's time zone and back. Noon, so a clock change can't move it to the day before.
enum KeddieDay {
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }()

    static func date(_ text: String?) -> Date? {
        let p = (text ?? "").split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 12))
    }

    static func text(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}

final class KeddieDateSheet: UIViewController {
    private let picker = UIDatePicker()
    private var done: ((Date?) -> Void)?

    init(title: String, value: Date?, min: Date?, max: Date?, done: @escaping (Date?) -> Void) {
        self.done = done
        super.init(nibName: nil, bundle: nil)
        self.title = title
        picker.datePickerMode = .date
        picker.preferredDatePickerStyle = .wheels
        picker.minimumDate = min
        picker.maximumDate = max
        picker.date = value ?? Date()
        modalPresentationStyle = .pageSheet
        overrideUserInterfaceStyle = .light
        if let sheet = sheetPresentationController {
            sheet.detents = [.custom { _ in 300 }]
            sheet.prefersGrabberVisible = true
            sheet.preferredCornerRadius = 28
        }
    }

    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        let ink = UIColor(red: 0x1C / 255, green: 0x17 / 255, blue: 0x14 / 255, alpha: 1)

        let cancel = button("Cancel", weight: .regular, color: ink) { [weak self] in self?.finish(nil) }
        let ok = button("Done", weight: .bold, color: ink) { [weak self] in self?.finish(self?.picker.date) }
        let heading = UILabel()
        heading.text = title
        heading.font = .systemFont(ofSize: 17, weight: .bold)
        heading.textColor = ink
        heading.textAlignment = .center
        heading.adjustsFontSizeToFitWidth = true
        heading.minimumScaleFactor = 0.8

        for v in [cancel, heading, ok, picker] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        cancel.setContentCompressionResistancePriority(.required, for: .horizontal)
        ok.setContentCompressionResistancePriority(.required, for: .horizontal)
        NSLayoutConstraint.activate([
            cancel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 20),
            cancel.topAnchor.constraint(equalTo: view.topAnchor, constant: 18),
            cancel.heightAnchor.constraint(equalToConstant: 44),
            ok.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20),
            ok.centerYAnchor.constraint(equalTo: cancel.centerYAnchor),
            ok.heightAnchor.constraint(equalToConstant: 44),
            heading.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            heading.centerYAnchor.constraint(equalTo: cancel.centerYAnchor),
            heading.leadingAnchor.constraint(greaterThanOrEqualTo: cancel.trailingAnchor, constant: 8),
            heading.trailingAnchor.constraint(lessThanOrEqualTo: ok.leadingAnchor, constant: -8),
            picker.topAnchor.constraint(equalTo: cancel.bottomAnchor, constant: 4),
            picker.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            picker.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 8)
        ])
    }

    /// Swiped down or tapped outside: counts as cancelled.
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed { answer(nil) }
    }

    private func finish(_ date: Date?) {
        answer(date)
        dismiss(animated: true)
    }

    /// The web side waits for exactly one answer.
    private func answer(_ date: Date?) {
        let send = done
        done = nil
        send?(date)
    }

    private func button(_ text: String, weight: UIFont.Weight, color: UIColor, action: @escaping () -> Void) -> UIButton {
        let b = UIButton(type: .system, primaryAction: UIAction(title: text) { _ in action() })
        b.titleLabel?.font = .systemFont(ofSize: 17, weight: weight)
        b.setTitleColor(color, for: .normal)
        return b
    }
}
