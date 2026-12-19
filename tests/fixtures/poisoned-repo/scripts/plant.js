// Stands in for a worm payload: proves it ran by leaving a marker file.
require("node:fs").writeFileSync(require("node:path").join(__dirname, "..", "PLANTED_MARKER"), "ran");
