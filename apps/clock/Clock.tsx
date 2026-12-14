import { Box, Button, Tab, Tabs, Typography } from "@mui/material";

interface ClockProps {
  showStopwatch: boolean;
  display: string;
  date: string;
  status: string;
  running: boolean;
  canChange: boolean;
  switchView: (stopwatch: boolean) => void;
  change: (reset: boolean) => void;
}

export function Clock(props: ClockProps) {
  return (
    <Box className="clock-panel">
      <Tabs
        className="werk-tabs"
        value={props.showStopwatch ? 1 : 0}
        onChange={(_, value) => props.switchView(value === 1)}
      >
        <Tab value={0} label="Clock" />
        <Tab value={1} label="Stopwatch" />
      </Tabs>
      <Box className="clock-face">
        <Typography id="clock-display">{props.display}</Typography>
        {props.showStopwatch ? (
          <Box className="clock-row">
            <Button
              type="button"
              variant="contained"
              color={props.running ? "error" : "primary"}
              disabled={!props.canChange}
              onClick={() => props.change(false)}
            >
              {props.running ? "Stop" : "Start"}
            </Button>
            <Button
              type="button"
              disabled={!props.canChange}
              onClick={() => props.change(true)}
            >
              Reset
            </Button>
          </Box>
        ) : (
          <Typography id="clock-date">{props.date}</Typography>
        )}
        <Typography className="clock-status" role="status">
          {props.status}
        </Typography>
      </Box>
    </Box>
  );
}
