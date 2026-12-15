import Capacitor
import CoreLocation
import UIKit

class ShiftController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ShiftLocation())
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@objc(ShiftLocation)
public final class ShiftLocation: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "ShiftLocation"
    public let jsName = "ShiftLocation"
    public let pluginMethods: [CAPPluginMethod] = ["start","stop","status"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private let gps = CLLocationManager()
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: .main)
    private var endpoint: URL?
    private var secret: String?
    private var deadline = Date.distantPast
    private var expires = Date.distantPast
    private var due = Date.distantPast
    private var timer: Timer?
    private var upload: URLSessionDataTask?
    private var message = "Sharing is off"

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.secret == nil, UIApplication.shared.applicationState == .active,
                  let raw = call.getString("url"), let url = URL(string: raw), url.scheme == "https",
                  let token = call.getString("token"), token.count == 64,
                  let end = call.getDouble("end"), end > Date().timeIntervalSince1970 * 1000,
                  self.gps.authorizationStatus != .denied, self.gps.authorizationStatus != .restricted
            else { call.reject("Location unavailable"); return }
            self.endpoint = url
            self.secret = token
            self.deadline = Date(timeIntervalSince1970: end/1000)
            self.expires = min(self.deadline, Date().addingTimeInterval(300))
            self.due = .distantPast
            self.message = "Waiting for GPS…"
            self.gps.delegate = self
            self.gps.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            self.gps.pausesLocationUpdatesAutomatically = false
            self.gps.allowsBackgroundLocationUpdates = true
            self.gps.showsBackgroundLocationIndicator = true
            self.timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self = self] _ in
                self?.checkExpiry()
            }
            if self.gps.authorizationStatus == .notDetermined { self.gps.requestWhenInUseAuthorization() }
            else { self.gps.startUpdatingLocation() }
            call.resolve()
        }
    }

    private func checkExpiry() {
        if secret != nil && Date() >= expires { finish("Sharing ended · shift or connection expired") }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard secret != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse: manager.startUpdatingLocation()
        case .denied, .restricted: finish("Location access denied · sharing off")
        default: break
        }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if (error as? CLError)?.code == .denied { finish("Location access denied · sharing off") }
        else if secret != nil { message = "Waiting for an accurate position…" }
    }

    private func request(_ body: [String: Any]) -> URLRequest? {
        guard let url = endpoint, let token = secret else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return req
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        checkExpiry()
        guard let token = secret, upload == nil, Date() >= due, let loc = locations.last,
              loc.horizontalAccuracy > 0, abs(loc.timestamp.timeIntervalSinceNow) < 30 else { return }
        let fix: [String: Any] = ["lat":loc.coordinate.latitude, "lng":loc.coordinate.longitude,
            "accuracy":loc.horizontalAccuracy, "captured":Int(loc.timestamp.timeIntervalSince1970*1000)]
        guard let req = request(["action":"share","consent":true,"fix":fix]) else { return }
        due = Date().addingTimeInterval(15)
        upload = network.dataTask(with: req) { [weak self] data, response, _ in
            guard let self = self, self.secret == token else { return }
            self.upload = nil
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            if (400..<500).contains(code) && code != 429 {
                self.finish("Sharing ended · check your shift and pair again")
                return
            }
            guard code == 200, let data = data,
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String:Any],
                  let interval = json["interval"] as? Double else {
                self.message = "Connection interrupted · retrying"
                return
            }
            self.due = Date().addingTimeInterval(interval)
            self.expires = min(self.deadline, Date().addingTimeInterval(max(300, interval*3)))
            self.message = "Sharing · last sync " + DateFormatter.localizedString(from: Date(), dateStyle: .none, timeStyle: .medium)
        }
        upload?.resume()
    }

    private func finish(_ reason: String) {
        gps.stopUpdatingLocation()
        timer?.invalidate()
        timer = nil
        upload?.cancel()
        upload = nil
        if let req = request(["action":"stop"]) { network.dataTask(with:req).resume() }
        secret = nil
        message = reason
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.finish("Sharing is off"); call.resolve() }
    }
    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.checkExpiry()
            call.resolve(["active":self.secret != nil, "message":self.message])
        }
    }
}
