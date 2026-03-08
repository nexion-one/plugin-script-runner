// Script Runner — Auto-discover and run project scripts
// Primary capability: Terminal Commands

var discoveredScripts = [];

function discoverNpmScripts() {
  var scripts = [];
  if (!nexion.fs.exists("package.json")) return scripts;

  try {
    var pkg = JSON.parse(nexion.fs.readFile("package.json"));
    if (!pkg.scripts) return scripts;

    var pm = "npm";
    if (nexion.fs.exists("bun.lockb")) pm = "bun";
    else if (nexion.fs.exists("yarn.lock")) pm = "yarn";
    else if (nexion.fs.exists("pnpm-lock.yaml")) pm = "pnpm";

    Object.keys(pkg.scripts).forEach(function (name) {
      scripts.push({
        name: name,
        command: pm + " run " + name,
        source: "package.json (" + pm + ")",
        raw: pkg.scripts[name]
      });
    });
  } catch (e) {}
  return scripts;
}

function discoverMakeTargets() {
  var scripts = [];
  if (!nexion.fs.exists("Makefile")) return scripts;

  try {
    var content = nexion.fs.readFile("Makefile");
    var lines = content.split("\n");
    lines.forEach(function (line) {
      // Match target lines like "build:" or "test: deps"
      var match = line.match(/^([a-zA-Z_][a-zA-Z0-9_.-]*):/);
      if (match && match[1].charAt(0) !== "." && match[1] !== "PHONY") {
        scripts.push({
          name: match[1],
          command: "make " + match[1],
          source: "Makefile",
          raw: "make " + match[1]
        });
      }
    });
  } catch (e) {}
  return scripts;
}

function discoverCargoAliases() {
  var scripts = [];
  if (!nexion.fs.exists(".cargo/config.toml") && !nexion.fs.exists(".cargo/config")) return scripts;

  var configFile = nexion.fs.exists(".cargo/config.toml") ? ".cargo/config.toml" : ".cargo/config";
  try {
    var content = nexion.fs.readFile(configFile);
    var inAliases = false;
    content.split("\n").forEach(function (line) {
      if (line.match(/^\[alias\]/)) { inAliases = true; return; }
      if (line.match(/^\[/)) { inAliases = false; return; }
      if (inAliases) {
        var match = line.match(/^(\w+)\s*=\s*"(.+)"/);
        if (match) {
          scripts.push({
            name: match[1],
            command: "cargo " + match[1],
            source: "Cargo aliases",
            raw: match[2]
          });
        }
      }
    });
  } catch (e) {}

  // Also add standard cargo commands if Cargo.toml exists
  if (nexion.fs.exists("Cargo.toml")) {
    ["build", "test", "run", "check", "clippy"].forEach(function (cmd) {
      scripts.push({
        name: cmd,
        command: "cargo " + cmd,
        source: "Cargo",
        raw: "cargo " + cmd
      });
    });
  }

  return scripts;
}

function discoverPythonScripts() {
  var scripts = [];

  if (nexion.fs.exists("pyproject.toml")) {
    try {
      var content = nexion.fs.readFile("pyproject.toml");
      var inScripts = false;
      content.split("\n").forEach(function (line) {
        if (line.match(/^\[.*scripts\]/)) { inScripts = true; return; }
        if (line.match(/^\[/)) { inScripts = false; return; }
        if (inScripts) {
          var match = line.match(/^(\w+)\s*=/);
          if (match) {
            scripts.push({
              name: match[1],
              command: match[1],
              source: "pyproject.toml",
              raw: line.trim()
            });
          }
        }
      });
    } catch (e) {}
  }

  return scripts;
}

function discover() {
  discoveredScripts = [];
  discoveredScripts = discoveredScripts.concat(discoverNpmScripts());
  discoveredScripts = discoveredScripts.concat(discoverMakeTargets());
  discoveredScripts = discoveredScripts.concat(discoverCargoAliases());
  discoveredScripts = discoveredScripts.concat(discoverPythonScripts());

  // Register a run command for each script
  discoveredScripts.forEach(function (script) {
    var cmdId = "scripts.run." + script.source.split(" ")[0].toLowerCase() + "." + script.name.replace(/[^a-zA-Z0-9]/g, "_");
    var title = script.name + "  (" + script.source + ")";
    nexion.commands.register(cmdId, title, function () {
      nexion.terminal.sendCommand(script.command);
    });
  });

  return discoveredScripts;
}

function formatScriptList(scripts) {
  if (scripts.length === 0) return "No scripts discovered.\n\nSupported: package.json, Makefile, Cargo aliases, pyproject.toml";

  var bySource = {};
  scripts.forEach(function (s) {
    if (!bySource[s.source]) bySource[s.source] = [];
    bySource[s.source].push(s);
  });

  var sections = [];
  Object.keys(bySource).forEach(function (source) {
    sections.push("## " + source);
    bySource[source].forEach(function (s) {
      sections.push("- **" + s.name + "** → `" + s.command + "`");
    });
    sections.push("");
  });

  return sections.join("\n");
}

function activate() {
  nexion.commands.register("scripts.discover", function () {
    var scripts = discover();
    nexion.notifications.showInfo("Discovered **" + scripts.length + "** scripts.");
  });

  nexion.commands.register("scripts.list", function () {
    if (discoveredScripts.length === 0) discover();
    nexion.notifications.show({
      message: formatScriptList(discoveredScripts),
      title: "Project Scripts (" + discoveredScripts.length + ")",
      level: "info",
      width: 600,
      height: 500
    });
  });

  nexion.workspace.onDidOpen(function () {
    discover();
  });

  // Discover on activate if project already open
  if (nexion.fs.cwd()) {
    discover();
  }
}

function deactivate() {
  discoveredScripts = [];
}
