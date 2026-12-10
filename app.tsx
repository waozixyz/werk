import { launchWerkzeug } from "./host/launch";

const { Workspace, close, mini, title } = launchWerkzeug();

export default (
  <window
    title={title()}
    w={mini ? 460 : 860}
    h={mini ? 420 : 720}
    onCloseRequest={close}
  >
    <Workspace />
  </window>
);
