import { readFileSync, writeFileSync } from 'node:fs'

const projectPath = 'ios/App/App.xcodeproj/project.pbxproj'
const buildId = 'A1B2C3D4E5F60718293A4B5C'
const fileId = 'A1B2C3D4E5F60718293A4B5D'

let project = readFileSync(projectPath, 'utf8')

if (project.includes('PrivacyInfo.xcprivacy')) {
  console.log('PrivacyInfo.xcprivacy is already registered.')
  process.exit(0)
}

project = project.replace(
  '/* End PBXBuildFile section */',
  `\t\t${buildId} /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = ${fileId} /* PrivacyInfo.xcprivacy */; };\n/* End PBXBuildFile section */`
)

project = project.replace(
  '/* End PBXFileReference section */',
  `\t\t${fileId} /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };\n/* End PBXFileReference section */`
)

project = project.replace(
  '\t\t\t\t504EC3131FED79650016851F /* Info.plist */,',
  `\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n\t\t\t\t${fileId} /* PrivacyInfo.xcprivacy */,`
)

project = project.replace(
  '\t\t\t\t504EC30D1FED79650016851F /* Main.storyboard in Resources */,',
  `\t\t\t\t504EC30D1FED79650016851F /* Main.storyboard in Resources */,\n\t\t\t\t${buildId} /* PrivacyInfo.xcprivacy in Resources */,`
)

if (project.includes('PrivacyInfo.xcprivacy') === false) {
  throw new Error('Could not register PrivacyInfo.xcprivacy in the Xcode project.')
}

writeFileSync(projectPath, project)
console.log('PrivacyInfo.xcprivacy added to the App target resources.')
