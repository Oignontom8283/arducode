/** Lexique des erreurs : reconnaît les échecs courants dans la sortie d'arduino-cli et explique causes et solutions. Pur (sans vscode). */

export type Tr = (message: string, ...args: (string | number | boolean)[]) => string;
export type Action = 'findLibrary' | 'installBoard' | 'selectPort' | 'selectBoard' | 'boardOptions';

interface Entry { id: string; match: RegExp; title: string; causes: string[]; fixes: string[]; action?: Action }
export interface Diagnosis { id: string; title: string; causes: string[]; fixes: string[]; action?: Action; arg?: string; evidence: string }

/** {0}, {1}… = groupes capturés par le motif. */
const entries = (tr: Tr): Entry[] => [
  { id: 'missing-header', match: /fatal error: ([^\s:]+\.(?:h|hpp|hh)): No such file or directory/, action: 'findLibrary',
    title: tr("The file \"{0}\" was not found."),
    causes: [tr("The library that provides it is not installed."), tr("It is installed, but outside the folders listed in library_paths (sketch.yaml), or use_global_libraries is false."), tr("The name is misspelled, or its case is wrong (Linux and macOS are case sensitive)."), tr("The file belongs to another board (for example avr/ headers with an ESP32 board).")],
    fixes: [tr("Install the library from the Libraries section of the Arducode side bar."), tr("Check library_paths and use_global_libraries in the arducode section of sketch.yaml."), tr("Compare the #include with the exact file name in the library."), tr("Check that the selected board is the right one.")] },
  { id: 'stray-character', match: /error: stray '(\\\d+|[^']*)' in program/,
    title: tr("A character in the code is not valid C++."),
    causes: [tr("Code copied from a web page or a document often brings curly quotes (“ ”), long dashes or invisible spaces."), tr("A character was typed with the wrong keyboard layout.")],
    fixes: [tr("Delete the quotes or the character at the reported line and type it again."), tr("Paste code as plain text, without formatting.")] },
  { id: 'undeclared', match: /error: '([^']+)' was not declared in this scope/,
    title: tr("\"{0}\" is not declared."),
    causes: [tr("A typo, or a wrong upper/lower case (Arduino is case sensitive)."), tr("A library is missing its #include line."), tr("The variable is declared inside another block, so it does not exist here."), tr("The feature does not exist on the selected board (for example Serial1 on an Uno).")],
    fixes: [tr("Compare the name with its declaration, letter by letter."), tr("Add the #include of the library that defines it."), tr("Declare the variable at the top of the file to use it everywhere."), tr("Check the selected board.")] },
  { id: 'no-type', match: /error: '([^']+)' does not name a type/,
    title: tr("\"{0}\" is not a known type."),
    causes: [tr("The #include of the library that defines this type is missing."), tr("In a .h or .cpp file, #include <Arduino.h> is missing (only .ino files get it automatically)."), tr("A typo or a wrong case in the type name."), tr("The line is outside a function, or a previous line is not closed.")],
    fixes: [tr("Add the #include of the library, before the line."), tr("Add #include <Arduino.h> at the top of the .h or .cpp file."), tr("Look at the lines just above for a missing ; or }.")] },
  { id: 'expected-token', match: /error: expected (?:'([^']+)'|[^\n]*?) (?:before|at end of input|after)|error: expected declaration before '\}' token/,
    title: tr("The code is incomplete or has an extra or missing symbol."),
    causes: [tr("A ; is missing at the end of the line before the reported one."), tr("Brackets or braces ( ) { } [ ] are not balanced."), tr("A } is missing at the end of the previous function, or there is one too many.")],
    fixes: [tr("Look at the end of the line just above the reported line."), tr("Put the cursor on a brace: the editor highlights its partner."), tr("Format the document (Shift+Alt+F): the indentation shows where a brace is missing.")] },
  { id: 'wrong-arguments', match: /error: (?:no matching function for call to|too (?:few|many) arguments to function)|error: invalid conversion from|error: cannot convert/,
    title: tr("A function is called with the wrong arguments."),
    causes: [tr("Too few, too many or wrongly typed arguments."), tr("The installed version of a library has a different API from the one the code was written for.")],
    fixes: [tr("Hover the function name to read its signature."), tr("Install the library version the example was written for (Libraries section, version selector).")] },
  { id: 'redefinition', match: /error: (?:redefinition of|conflicting declaration|previous declaration of)/,
    title: tr("The same name is defined twice."),
    causes: [tr("Two functions or variables share a name, possibly in two different tabs of the sketch."), tr("A header file is included several times without a guard."), tr("The same library exists in two folders.")],
    fixes: [tr("Rename one of them, or delete the duplicate."), tr("Add #pragma once at the top of your .h files."), tr("Keep a single copy of each library.")] },
  { id: 'missing-setup-loop', match: /undefined reference to `(setup|loop)'/,
    title: tr("The function {0}() is missing."),
    causes: [tr("The sketch has no setup() or no loop() function, or one is misspelled (Setup, loop2…)."), tr("The functions are in a .cpp file instead of the .ino file."), tr("The wrong folder was compiled.")],
    fixes: [tr("Add void setup() { } and void loop() { } to the main .ino file."), tr("Check the spelling, in lowercase.")] },
  { id: 'undefined-reference', match: /undefined reference to `([^']+)'/,
    title: tr("The linker cannot find \"{0}\"."),
    causes: [tr("The function is declared but never written."), tr("The library that contains it is only partly installed: its .cpp files are not compiled."), tr("The definition does not match the declaration (different arguments, missing const).")],
    fixes: [tr("Write the function, or remove the call."), tr("Reinstall the library, and check its layout: lib/Name/src/ or lib/Name/ with its files directly inside."), tr("Make the declaration and the definition identical.")] },
  { id: 'multiple-definition', match: /multiple definition of `([^']+)'/,
    title: tr("\"{0}\" is defined in several files."),
    causes: [tr("A variable or function is written (not only declared) in a header included by several .cpp files."), tr("Two files or two libraries define the same name.")],
    fixes: [tr("Put the definition in one .cpp file, and only declare it in the header (extern for a variable)."), tr("Mark small functions in headers as inline.")] },
  { id: 'flash-full', match: /text section exceeds available space|Sketch too big|region `(?:text|FLASH|flash|irom\w*)' overflowed|will not fit in region `text'/,
    title: tr("The program does not fit in the board's memory."),
    causes: [tr("Too many libraries or too much code for this board."), tr("The selected board has less memory than the real one (for example an Uno selected for a bigger board)."), tr("Large texts and tables stored in program memory.")],
    fixes: [tr("Remove the libraries and functions you do not use."), tr("Check the selected board and its options (for ESP32: the partition scheme)."), tr("Wrap fixed texts with F(\"...\") in Serial.print calls.")], action: 'boardOptions' },
  { id: 'ram-full', match: /data section exceeds available space|region `(?:data|RAM|ram|dram\w*)' overflowed|Not enough memory|Low memory available/,
    title: tr("The program needs more RAM than the board has."),
    causes: [tr("Large arrays or buffers."), tr("Many fixed texts, which use RAM unless they are stored in program memory."), tr("Large libraries (screens, SD cards, networking).")],
    fixes: [tr("Reduce the size of the arrays and buffers."), tr("Wrap fixed texts with F(\"...\") and use PROGMEM for tables."), tr("Use a board with more RAM.")] },
  { id: 'no-board', match: /Missing FQBN|no FQBN provided/i, action: 'selectBoard',
    title: tr("No board is selected."),
    causes: [tr("The project has no board yet.")],
    fixes: [tr("Choose a board from the Arducode side bar, or set default_fqbn in sketch.yaml.")] },
  { id: 'board-unknown', match: /Platform '([^']+)' not found|platform not installed|Invalid FQBN|Error resolving FQBN|unknown package/i, action: 'installBoard',
    title: tr("The board support is not installed, or the board name is wrong."),
    causes: [tr("The package for this board (the \"core\") is not installed on this computer."), tr("The board name in sketch.yaml (default_fqbn) has a typo; it looks like vendor:architecture:board."), tr("Third-party boards (ESP32, ESP8266…) need an extra board manager URL.")],
    fixes: [tr("Install the board support from the Boards section of the Arducode side bar."), tr("Choose the board again from the side bar instead of typing it."), tr("Add the vendor's URL to additional_board_urls in the arducode section of sketch.yaml, then refresh the lists.")] },
  { id: 'no-upload-port', match: /no upload port provided/, action: 'selectPort',
    title: tr("No port is selected for the upload."),
    causes: [tr("The board is not connected, or no port was chosen.")],
    fixes: [tr("Plug in the board, then choose the port from the side bar.")] },
  { id: 'port-permission', match: /Permission denied[^\n]*\/dev\/|\/dev\/[^\n]*Permission denied/i, action: 'selectPort',
    title: tr("Access to the serial port is denied."),
    causes: [tr("On Linux, your user is not in the group that may use serial ports (dialout, or uucp on Arch).")],
    fixes: [tr("Run: sudo usermod -aG dialout $USER (uucp on Arch), then log out and back in.")] },
  { id: 'port-busy', match: /Access is denied|device or resource busy|port (?:is )?busy|could not open port|can't open device "[^"]+": (?:Access|Device or resource)/i, action: 'selectPort',
    title: tr("The serial port cannot be opened."),
    causes: [tr("Another program uses the port: the Arducode serial monitor, another editor, a terminal."), tr("The board was unplugged and plugged again, and got another port."), tr("The cable only charges and has no data lines.")],
    fixes: [tr("Close the other program that uses the port (disconnect the serial monitor)."), tr("Choose the port again from the side bar."), tr("Try another USB cable or port.")] },
  { id: 'port-missing', match: /cannot open port [^\n]*No such file|can't open device "[^"]+": (?:No such file|The system cannot find)|No such file or directory[^\n]*(?:\/dev\/tty|COM\d+)/i, action: 'selectPort',
    title: tr("The selected port does not exist."),
    causes: [tr("The board is unplugged, or its port changed."), tr("The USB driver is missing (CH340, CP210x, FTDI clones).")],
    fixes: [tr("Plug in the board, then choose the port again from the side bar."), tr("Install the USB driver of your board's chip.")] },
  { id: 'no-sync', match: /stk500_(?:recv|getsync)\(\)|programmer is not responding|not in sync|avrdude[^\n]*(?:timeout|no response)/i, action: 'boardOptions',
    title: tr("The board does not answer during the upload."),
    causes: [tr("The wrong board or the wrong port is selected."), tr("Arduino Nano clones often need the old bootloader."), tr("Another program holds the port (serial monitor)."), tr("The cable has no data lines, or the board has no bootloader.")],
    fixes: [tr("Check the board and the port in the side bar."), tr("For a Nano, open the board options and choose Processor: ATmega328P (Old Bootloader)."), tr("Disconnect the serial monitor and any other program using the port."), tr("Try another cable.")] },
  { id: 'wrong-signature', match: /Invalid device signature|device signature = 0x(?:000000|ffffff)/i,
    title: tr("The chip does not answer as expected."),
    causes: [tr("The selected board does not match the chip."), tr("With an external programmer: wiring problem, or the target is not powered.")],
    fixes: [tr("Select the board that matches the chip."), tr("Check the wiring and the power of the target board.")] },
  { id: 'esp-connect', match: /Failed to connect to ESP|Wrong boot mode|Timed out waiting for packet header|A fatal error occurred: (?:Failed to connect|Could not open)/i,
    title: tr("The ESP board cannot be put in upload mode."),
    causes: [tr("Many ESP boards must be switched to upload mode by hand."), tr("A charge-only cable, or a missing USB driver."), tr("An upload speed too high for the board.")],
    fixes: [tr("Hold the BOOT button while the upload says \"Connecting...\", then release it."), tr("Use a data cable and install the CP210x or CH340 driver."), tr("Lower the upload speed in the board options.")], action: 'boardOptions' },
  { id: 'bad-project-file', match: /error loading sketch project file/i,
    title: tr("The project file sketch.yaml is not valid."),
    causes: [tr("A syntax error: YAML does not accept tabs for indentation, and needs a space after each colon."), tr("A value of the wrong type for a key that Arduino knows (for example default_fqbn written as a list).")],
    fixes: [tr("Open sketch.yaml and fix the line given in the message."), tr("Indent with spaces only, never with tabs."), tr("Or delete the file: Arducode creates it again when you choose a board.")] },
  { id: 'bad-sketch', match: /Can't open sketch|main file missing from sketch|no valid sketch found|is not a valid sketch/i,
    title: tr("The sketch folder is not valid."),
    causes: [tr("The main file must have the same name as its folder: Blink/Blink.ino."), tr("The folder contains no .ino file.")],
    fixes: [tr("Rename the main .ino file after its folder (or the folder after the file)."), tr("Open the folder of the sketch, not a parent folder.")] },
  { id: 'bad-library', match: /Invalid library found|no header files found|library\.properties[^\n]*(?:not found|missing)/i,
    title: tr("A library folder has the wrong layout."),
    causes: [tr("A .zip was unpacked with an extra folder level."), tr("The folder contains no header file.")],
    fixes: [tr("Each library is lib/Name/ with its .h and .cpp files, or with a src/ folder inside."), tr("Move the files up one level, or reinstall the library from the side bar.")] },
  { id: 'clock', match: /signature expired|system clock/i,
    title: tr("The computer clock seems wrong."),
    causes: [tr("The Arduino catalog is signed, and a wrong date makes the signature look expired.")],
    fixes: [tr("Set the date and time automatically, then refresh the lists.")] },
  { id: 'network', match: /dial tcp|no such host|connection refused|i\/o timeout|TLS handshake|Temporary failure in name resolution|x509|Get "https?:[^"]+"/i,
    title: tr("A download failed."),
    causes: [tr("No internet connection, or a proxy, VPN or firewall blocks it."), tr("A board manager URL is wrong or no longer available.")],
    fixes: [tr("Check the connection and try again."), tr("Check additional_board_urls in the arducode section of sketch.yaml.")] },
  { id: 'tool-missing', match: /(?:fork\/exec|exec:)[^\n]*(?:no such file|not found|cannot find)|executable file not found|Tool [^\n]* not installed|error while loading shared libraries/i, action: 'installBoard',
    title: tr("A tool of the board support is missing or damaged."),
    causes: [tr("The installation of the board support was interrupted."), tr("An antivirus removed a compiler file.")],
    fixes: [tr("Uninstall and install the board support again from the Boards section."), tr("Allow the Arduino data folder in your antivirus.")] },
];

const fill = (s: string, m: RegExpExecArray) => s.replace(/\{(\d)\}/g, (_, i) => m[+i + 1] ?? '');

function lineAround(text: string, at: number): string {
  const start = text.lastIndexOf('\n', at) + 1, end = text.indexOf('\n', at);
  return text.slice(start, end < 0 ? undefined : end).trim().slice(0, 300);
}

/** Explications des échecs reconnus dans la sortie, du plus précis au plus général. */
export function diagnose(text: string, tr: Tr): Diagnosis[] {
  const found: Diagnosis[] = [];
  for (const e of entries(tr)) {
    const m = e.match.exec(text);
    if (!m) { continue; }
    found.push({ id: e.id, title: fill(e.title, m), causes: e.causes.map(c => fill(c, m)), fixes: e.fixes.map(f => fill(f, m)), action: e.action, arg: m[1], evidence: lineAround(text, m.index) });
  }
  return found;
}

/** Tout le lexique, pour la consultation libre. */
export function catalog(tr: Tr): Diagnosis[] {
  return entries(tr).map(e => ({ id: e.id, title: e.title.replace(/"?\{\d\}"?/g, '…'), causes: e.causes, fixes: e.fixes, action: e.action, evidence: '' }));
}
