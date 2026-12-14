import { parseJson, service } from "ziran";
import { isObject } from "ziran/json/json";
import { connect, poll, close } from "ziran/websocket/websocket";

const webSocket = service("websocket");

export function profileTransport(browser: boolean) {
  function open(url: string, token: string) {
    if (browser) {
      // Browser WebSocket only accepts subprotocols. Mesh negotiates mesh-sync-v1.
      const raw = webSocket(
        JSON.stringify({
          op: "connect",
          url,
          headers: [
            { name: "Sec-WebSocket-Protocol", value: "mesh-sync-v1,bearer." + token }
          ]
        })
      );
      if (raw === undefined) {
        return 0;
      }
      const result = parseJson(raw).value;
      return isObject(result) &&
        result.state === "started" &&
        typeof result.id === "number"
        ? result.id
        : 0;
    }
    const result = connect({
      url,
      headers: [{ name: "Authorization", value: "Bearer " + token }]
    });
    return result.state === "started" ? result.id : 0;
  }
  function read(id: number, receive: (text: string) => void) {
    const result = poll(id);
    if (result.state === "events") {
      for (let i = 0; i < result.messages.length; i++) {
        const message = result.messages[i];
        if ("text" in message) {
          receive(message.text);
        }
      }
      return result.closed === 0;
    }
    return result.state === "open" || result.state === "pending";
  }
  return {
    open,
    read,
    close: (id: number) => {
      return close(id).state === "closed";
    }
  };
}
