import type { Resource } from "ziran";
import * as camera from "ziran/camera/camera";
import { decodeImage } from "ziran/qr/frame";
import { relayPairing } from "waozi/entity/pairing";
import { connectPairingScanner, offerPairing } from "waozi/entity/profile";
import type { ScanStatus } from "waozi/entity/profile";

function status(frame: camera.Status): ScanStatus {
  return {
    state: frame.state, reason: frame.reason, frame: frame.frame,
    preview: frame.preview as Resource | undefined, luma: frame.luma
  };
}

// Profile opens the camera only when the user starts scanning a link.
export function preparePairing() {
  offerPairing(relayPairing());
  connectPairingScanner({
    open: () => status(camera.open("back")),
    poll: () => status(camera.poll()),
    close: () => { camera.close(); },
    settings: () => status(camera.openSettings()),
    decode: (luma) => {
      const read = decodeImage(luma);
      return read.ok ? (read as { ok: true; text: string }).text : "";
    }
  });
}
