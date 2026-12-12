package expo.modules.bimnfc

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.cardemulation.CardEmulation
import android.nfc.tech.IsoDep
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * BimPay sans contact entre deux téléphones Android.
 *  - startEmitting(payload) : ce téléphone (qui reçoit) transmet `payload` au
 *    téléphone qui s'approche.
 *  - startReading() : ce téléphone (qui paie) lit le `payload` de l'autre et
 *    l'envoie au JavaScript (événement onPayload).
 * L'argent ne transite jamais par NFC : seul « qui reçoit, combien » est lu,
 * le paiement passe ensuite par le serveur comme pour un QR code.
 */
class BimNfcModule : Module() {
  private val context: Context?
    get() = appContext.reactContext

  private val adapter: NfcAdapter?
    get() = context?.let { NfcAdapter.getDefaultAdapter(it) }

  private var reading = false

  override fun definition() = ModuleDefinition {
    Name("BimNfc")

    Events("onPayload", "onPayloadRead")

    // Puce NFC présente sur ce téléphone.
    Function("isSupported") {
      adapter != null
    }

    // NFC activé dans les réglages du téléphone.
    Function("isEnabled") {
      adapter?.isEnabled == true
    }

    // Ce téléphone peut émettre (se comporter comme une carte).
    Function("canEmit") {
      adapter != null &&
        context?.packageManager?.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION) == true
    }

    Function("startEmitting") { payload: String ->
      val bytes = payload.toByteArray(Charsets.UTF_8)
      if (bytes.isEmpty() || bytes.size > BimHceService.MAX_PAYLOAD) return@Function false
      BimHceService.payload = bytes
      BimHceService.onRead = { sendEvent("onPayloadRead", mapOf("at" to System.currentTimeMillis().toDouble())) }
      preferOurService(true)
      true
    }

    Function("stopEmitting") {
      BimHceService.payload = null
      BimHceService.onRead = null
      preferOurService(false)
    }

    Function("startReading") {
      val nfc = adapter ?: return@Function false
      val activity = appContext.currentActivity ?: return@Function false
      if (!nfc.isEnabled) return@Function false
      reading = true
      activity.runOnUiThread {
        try {
          nfc.enableReaderMode(
            activity,
            { tag -> readTag(tag) },
            NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK,
            null
          )
        } catch (_: Throwable) {
          reading = false
        }
      }
      true
    }

    Function("stopReading") {
      stopReader()
    }

    OnDestroy {
      stopReader()
      BimHceService.payload = null
      BimHceService.onRead = null
    }
  }

  private fun stopReader() {
    if (!reading) return
    reading = false
    val nfc = adapter ?: return
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      try {
        nfc.disableReaderMode(activity)
      } catch (_: Throwable) {
      }
    }
  }

  private fun readTag(tag: Tag) {
    val iso = IsoDep.get(tag) ?: return
    try {
      iso.connect()
      iso.timeout = 3000
      val response = iso.transceive(BimHceService.selectCommand())
      val n = response.size
      if (n < 3 || response[n - 2] != 0x90.toByte() || response[n - 1] != 0x00.toByte()) return
      val data = String(response, 0, n - 2, Charsets.UTF_8)
      sendEvent("onPayload", mapOf("data" to data))
    } catch (_: Throwable) {
      // Téléphone éloigné trop tôt : le payeur n'a qu'à le rapprocher de nouveau.
    } finally {
      try {
        iso.close()
      } catch (_: Throwable) {
      }
    }
  }

  // Tant que l'écran « Recevoir » est ouvert, notre service a la priorité sur
  // les autres applications de paiement sans contact du téléphone.
  private fun preferOurService(on: Boolean) {
    val nfc = adapter ?: return
    val activity: Activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      try {
        val emulation = CardEmulation.getInstance(nfc)
        if (on) {
          emulation.setPreferredService(activity, ComponentName(activity, BimHceService::class.java))
        } else {
          emulation.unsetPreferredService(activity)
        }
      } catch (_: Throwable) {
      }
    }
  }
}
