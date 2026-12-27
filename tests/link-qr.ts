// The integration runner supplies one synthetic QR in its private working directory.
import { print } from "ziran";
import { decodeFile } from "ziran/qr/qr";
import { writeNewText } from "ziran/process/process";

const decoded = decodeFile("link.png", 1048576);
if (!decoded.ok || !decoded.text.startsWith("inbe-link:2:") ||
    !writeNewText("decoded.txt", decoded.text)) throw new Error("Pairing QR mismatch");
print("Pairing QR decoded");
