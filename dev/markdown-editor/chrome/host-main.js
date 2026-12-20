// Starts the host on Chrome's pipes. Chrome closes the input when the page goes away, which ends the process.
import { serve } from "./host.js";

serve(process.stdin, process.stdout);
process.stdin.on("end", () => process.exit(0));
