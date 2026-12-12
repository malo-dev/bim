import ExpoModulesCore
import MultipeerConnectivity
import UIKit

/// BimPay à proximité entre deux iPhone (Bluetooth / Wi-Fi, sans internet).
///  - startAdvertising : cet iPhone (qui reçoit) annonce « qui reçoit, combien ».
///  - startBrowsing : cet iPhone (qui paie) liste les personnes qui reçoivent à côté.
/// Aucune connexion n'est ouverte entre les téléphones et l'argent ne transite
/// pas ici : le paiement passe ensuite par le serveur, comme pour un QR code.
public final class BimNearbyModule: Module {
  private static let serviceType = "bimpay"

  private var advertiser: MCNearbyServiceAdvertiser?
  private var browser: MCNearbyServiceBrowser?
  private var advertiserDelegate: AdvertiserDelegate?
  private var browserDelegate: BrowserDelegate?

  public func definition() -> ModuleDefinition {
    Name("BimNearby")

    Events("onPeerFound", "onPeerLost")

    Function("startAdvertising") { (name: String, payload: String) -> Bool in
      // Limite d'une annonce Bonjour : 255 octets par couple clé/valeur.
      guard !payload.isEmpty, payload.utf8.count <= 240 else {
        return false
      }
      DispatchQueue.main.async {
        self.stopAdvertisingNow()
        let delegate = AdvertiserDelegate()
        let peer = MCPeerID(displayName: BimNearbyModule.peerName(name))
        let advertiser = MCNearbyServiceAdvertiser(peer: peer, discoveryInfo: ["d": payload], serviceType: BimNearbyModule.serviceType)
        advertiser.delegate = delegate
        advertiser.startAdvertisingPeer()
        self.advertiserDelegate = delegate
        self.advertiser = advertiser
      }
      return true
    }

    Function("stopAdvertising") {
      DispatchQueue.main.async {
        self.stopAdvertisingNow()
      }
    }

    Function("startBrowsing") { () -> Bool in
      DispatchQueue.main.async {
        self.stopBrowsingNow()
        let delegate = BrowserDelegate()
        delegate.onFound = { [weak self] id, name, data in
          self?.sendEvent("onPeerFound", ["id": id, "name": name, "data": data])
        }
        delegate.onLost = { [weak self] id in
          self?.sendEvent("onPeerLost", ["id": id])
        }
        let peer = MCPeerID(displayName: BimNearbyModule.peerName(UIDevice.current.name))
        let browser = MCNearbyServiceBrowser(peer: peer, serviceType: BimNearbyModule.serviceType)
        browser.delegate = delegate
        browser.startBrowsingForPeers()
        self.browserDelegate = delegate
        self.browser = browser
      }
      return true
    }

    Function("stopBrowsing") {
      DispatchQueue.main.async {
        self.stopBrowsingNow()
      }
    }

    OnDestroy {
      DispatchQueue.main.async {
        self.stopAdvertisingNow()
        self.stopBrowsingNow()
      }
    }
  }

  private func stopAdvertisingNow() {
    advertiser?.stopAdvertisingPeer()
    advertiser?.delegate = nil
    advertiser = nil
    advertiserDelegate = nil
  }

  private func stopBrowsingNow() {
    browser?.stopBrowsingForPeers()
    browser?.delegate = nil
    browser = nil
    browserDelegate = nil
  }

  /// Nom affiché : non vide et au plus 63 octets (limite de MCPeerID).
  private static func peerName(_ raw: String) -> String {
    var name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if name.isEmpty {
      name = "Membre BIMNEXT"
    }
    while name.utf8.count > 60 {
      name.removeLast()
    }
    return name
  }
}

private final class AdvertiserDelegate: NSObject, MCNearbyServiceAdvertiserDelegate {
  // Aucune connexion n'est acceptée : seules les informations annoncées servent.
  func advertiser(
    _ advertiser: MCNearbyServiceAdvertiser,
    didReceiveInvitationFromPeer peerID: MCPeerID,
    withContext context: Data?,
    invitationHandler: @escaping (Bool, MCSession?) -> Void
  ) {
    invitationHandler(false, nil)
  }

  func advertiser(_ advertiser: MCNearbyServiceAdvertiser, didNotStartAdvertisingPeer error: Error) {}
}

private final class BrowserDelegate: NSObject, MCNearbyServiceBrowserDelegate {
  var onFound: ((String, String, String) -> Void)?
  var onLost: ((String) -> Void)?

  func browser(_ browser: MCNearbyServiceBrowser, foundPeer peerID: MCPeerID, withDiscoveryInfo info: [String: String]?) {
    guard let data = info?["d"], !data.isEmpty else {
      return
    }
    onFound?(String(peerID.hash), peerID.displayName, data)
  }

  func browser(_ browser: MCNearbyServiceBrowser, lostPeer peerID: MCPeerID) {
    onLost?(String(peerID.hash))
  }

  func browser(_ browser: MCNearbyServiceBrowser, didNotStartBrowsingForPeers error: Error) {}
}
