/** A native "save as" result belongs to the one export it was started for. It may change the screen only while that export is still the
 * one waiting (a newer export replaces it) and the wallet session that made it is still the same (a lock, another wallet or a new
 * preparation changes the epoch). Used by the backup screens in the Silo Android app; the web never gets such a result. */
export function siloSaveReceiptApplies(pending,receipt){
 return Boolean(pending&&receipt)&&typeof pending.exportId==='string'&&pending.exportId===receipt.exportId&&pending.epoch===receipt.epoch;
}
