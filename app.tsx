import { launchWerkzeug } from "./host/launch";

const { Workspace, mini } = launchWerkzeug();

export default (
  <window title="Werkzeug" w={mini ? 460 : 860} h={mini ? 420 : 720}>
    <Workspace />
  </window>
);
