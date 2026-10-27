/** Copies `text` to the clipboard and says so with `message` (or says the clipboard is unavailable). */
export async function copyText(text: string, message: string, say: (message: string) => void) {
  try {
    await navigator.clipboard.writeText(text)
    say(message)
  } catch {
    say('Clipboard unavailable')
  }
}
