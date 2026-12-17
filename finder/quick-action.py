# Builds the "Add to Are.na" Quick Action into ~/Library/Services (right-click › Quick Actions).
# Usage: python3 finder/quick-action.py <path to this project>
import plistlib, uuid, os, sys
APP = sys.argv[1]
OUT = os.path.expanduser('~/Library/Services/Add to Are.na.workflow')
os.makedirs(OUT + '/Contents', exist_ok=True)

script = f'''# Add to Are.na — hands the selected files to the Are.na menu bar app (see main.js: listenForAdds)
SOCK="$HOME/Library/Application Support/Are.na/add.sock"
if [ -S "$SOCK" ] && {{ printf '%s\\n' "$@"; printf '\\n'; }} | /usr/bin/nc -U -w 2 "$SOCK"; then exit 0; fi
# not running: start it with the files
APP="{APP}"
nohup "$APP/node_modules/electron/dist/$(cat "$APP/node_modules/electron/path.txt")" "$APP" --add "$@" >/dev/null 2>&1 &
'''

u = lambda: str(uuid.uuid4()).upper()
action = {
  'AMAccepts': {'Container': 'List', 'Optional': True, 'Types': ['com.apple.cocoa.string']},
  'AMActionVersion': '2.0.3', 'AMApplication': ['Automator'],
  'AMParameterProperties': {k: {} for k in ['COMMAND_STRING', 'CheckedForUserDefaultShell', 'inputMethod', 'shell', 'source']},
  'AMProvides': {'Container': 'List', 'Types': ['com.apple.cocoa.string']},
  'ActionBundlePath': '/System/Library/Automator/Run Shell Script.action',
  'ActionName': 'Run Shell Script',
  'ActionParameters': {'COMMAND_STRING': script, 'CheckedForUserDefaultShell': True, 'inputMethod': 1, 'shell': '/bin/zsh', 'source': ''},
  'BundleIdentifier': 'com.apple.RunShellScript', 'CFBundleVersion': '2.0.3',
  'CanShowSelectedItemsWhenRun': False, 'CanShowWhenRun': True,
  'Category': ['AMCategoryUtilities'], 'Class Name': 'RunShellScriptAction',
  'InputUUID': u(), 'Keywords': ['Shell', 'Script', 'Command', 'Run', 'Unix'], 'OutputUUID': u(), 'UUID': u(),
  'UnlocalizedApplications': ['Automator'],
  'arguments': {'0': {'default value': 0, 'name': 'inputMethod', 'required': '0', 'type': '0', 'uuid': '0'},
                '1': {'default value': False, 'name': 'CheckedForUserDefaultShell', 'required': '0', 'type': '0', 'uuid': '1'},
                '2': {'default value': '', 'name': 'source', 'required': '0', 'type': '0', 'uuid': '2'},
                '3': {'default value': '', 'name': 'COMMAND_STRING', 'required': '0', 'type': '0', 'uuid': '3'},
                '4': {'default value': '/bin/sh', 'name': 'shell', 'required': '0', 'type': '0', 'uuid': '4'}},
  'isViewVisible': 1, 'location': '309.000000:253.000000',
  'nibPath': '/System/Library/Automator/Run Shell Script.action/Contents/Resources/Base.lproj/main.nib',
}
finder = '/System/Library/CoreServices/Finder.app'
doc = {
  'AMApplicationBuild': '523', 'AMApplicationVersion': '2.10', 'AMDocumentVersion': '2',
  'actions': [{'action': action, 'isViewVisible': 1}],
  'connectors': {},
  'workflowMetaData': {
    'applicationBundleIDsByPath': {}, 'applicationPaths': [], 'inputTypeIdentifier': 'com.apple.Automator.fileSystemObject',
    'outputTypeIdentifier': 'com.apple.Automator.nothing', 'presentationMode': 15, 'processesInput': False,
    'serviceInputTypeIdentifier': 'com.apple.Automator.fileSystemObject',
    'serviceOutputTypeIdentifier': 'com.apple.Automator.nothing', 'serviceProcessesInput': False,
    'systemImageName': 'NSActionTemplate', 'useAutomaticInputType': False,
    'workflowTypeIdentifier': 'com.apple.Automator.servicesMenu',
  },
}
info = {
  'NSServices': [{
    'NSBackgroundColorName': 'background', 'NSIconName': 'NSActionTemplate',
    'NSMenuItem': {'default': 'Add to Are.na'}, 'NSMessage': 'runWorkflowAsService',
    'NSSendFileTypes': ['public.item'],
  }],
}
with open(OUT + '/Contents/document.wflow', 'wb') as f: plistlib.dump(doc, f)
with open(OUT + '/Contents/Info.plist', 'wb') as f: plistlib.dump(info, f)
print(OUT)
