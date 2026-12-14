import { launchWerkzeug } from "./host/launch";

import { nativeWorkbook } from "./host/native-workbook";
import workbook from "./build/workbook.zx.bin";

const { Workspace, close, mini, title } = launchWerkzeug({
  workbook: { image: workbook, documentSession: nativeWorkbook }
});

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
