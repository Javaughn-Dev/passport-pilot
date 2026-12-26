/*
 * ConnectionStore.kt: remembers your Home Assistant address and token on this phone.
 *
 * The token works like a password, so it is encrypted (scrambled) before it is saved.
 * The key that unscrambles it lives in the Android Keystore, a protected part of the phone.
 * Other apps can't read the token, and it is never written into this project's files.
 *
 * CHANGE WITH CARE: this file protects your token. Most design changes never need to touch it.
 */
package com.passportpilot.app.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The two things needed to talk to Home Assistant, kept together. */
data class Connection(val address: String, val token: String) {
    // If this is ever printed in a log while hunting a bug, hide the token.
    override fun toString() = "Connection(address=$address, token=hidden)"
}

class ConnectionStore(context: Context) {

    // SharedPreferences is Android's small notebook for saving an app's settings.
    // MODE_PRIVATE means only this app can open it.
    private val notebook = context.getSharedPreferences("connection", Context.MODE_PRIVATE)

    /** Saves the address, and an encrypted copy of the token. */
    fun save(connection: Connection) {
        val cipher = Cipher.getInstance(ENCRYPTION_METHOD)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val scrambledToken = cipher.doFinal(connection.token.toByteArray())

        notebook.edit()
            .putString("address", connection.address)
            .putString("token", toText(scrambledToken))
            // The "iv" is a random starting value. It isn't secret, but it's needed to unscramble.
            .putString("iv", toText(cipher.iv))
            .apply()
    }

    /** Returns the saved connection, or null (nothing) if the app hasn't been set up yet. */
    fun load(): Connection? {
        // "?: return null" means: if this is missing, stop here and return nothing.
        val address = notebook.getString("address", null) ?: return null
        val scrambledToken = notebook.getString("token", null) ?: return null
        val iv = notebook.getString("iv", null) ?: return null

        return try {
            val cipher = Cipher.getInstance(ENCRYPTION_METHOD)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, toBytes(iv)))
            Connection(address, String(cipher.doFinal(toBytes(scrambledToken))))
        } catch (_: GeneralSecurityException) {
            // The key is gone or doesn't match. The app will simply ask you to set it up again.
            null
        }
    }

    /** Deletes the saved address and token from this phone. */
    fun forget() {
        notebook.edit().clear().apply()
    }

    /** Finds this app's encryption key, or makes one the first time. */
    private fun getOrCreateKey(): SecretKey {
        val keystore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (keystore.getKey(KEY_NAME, null) as? SecretKey)?.let { return it }

        val rules = KeyGenParameterSpec.Builder(
            KEY_NAME,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            .apply { init(rules) }
            .generateKey()
    }

    // Encrypted data is raw bytes, but the notebook stores text. These convert between the two.
    private fun toText(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)
    private fun toBytes(text: String) = Base64.decode(text, Base64.NO_WRAP)

    // Fixed names used above. Changing them makes the app forget a token you already saved.
    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val KEY_NAME = "home_assistant_token"
        const val ENCRYPTION_METHOD = "AES/GCM/NoPadding"
    }
}
