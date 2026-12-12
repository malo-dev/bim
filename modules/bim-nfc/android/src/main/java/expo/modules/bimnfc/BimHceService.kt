package expo.modules.bimnfc

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

/**
 * Côté « recevoir » : répond au téléphone du payeur avec les informations du
 * paiement (identifiant du compte, montant demandé). Aucune donnée n'est
 * transmise tant que l'écran BimPay · Recevoir n'a rien déposé dans [payload].
 */
class BimHceService : HostApduService() {
  override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
    val data = payload
    if (commandApdu == null || data == null || !isSelectBimPay(commandApdu)) return NOT_FOUND
    onRead?.invoke()
    return data + OK
  }

  override fun onDeactivated(reason: Int) {}

  companion object {
    val AID: ByteArray = byteArrayOf(0xF0.toByte(), 0x42, 0x49, 0x4D, 0x50, 0x41, 0x59)
    val OK: ByteArray = byteArrayOf(0x90.toByte(), 0x00)
    val NOT_FOUND: ByteArray = byteArrayOf(0x6A, 0x82.toByte())

    /** Longueur maximale transmise en une seule réponse (APDU court). */
    const val MAX_PAYLOAD = 240

    @Volatile
    var payload: ByteArray? = null

    @Volatile
    var onRead: (() -> Unit)? = null

    /** Commande SELECT (00 A4 04 00) visant l'identifiant BimPay. */
    fun selectCommand(): ByteArray =
      byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, AID.size.toByte()) + AID + byteArrayOf(0x00)

    private fun isSelectBimPay(apdu: ByteArray): Boolean {
      if (apdu.size < 5 + AID.size) return false
      if (apdu[0] != 0x00.toByte() || apdu[1] != 0xA4.toByte() || apdu[2] != 0x04.toByte()) return false
      if ((apdu[4].toInt() and 0xFF) != AID.size) return false
      for (i in AID.indices) if (apdu[5 + i] != AID[i]) return false
      return true
    }
  }
}
