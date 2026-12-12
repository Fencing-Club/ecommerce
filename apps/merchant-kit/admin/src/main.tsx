import { render } from "preact"
import { appBridgeApi } from "./adminApi"
import { App } from "./App"

const root = document.getElementById("app")
if (root) {
  render(<App api={appBridgeApi()} path={location.pathname} />, root)
}
