// Imported first by the program: an older Node would stop somewhere in the middle, with an error that says nothing of the version.
const NEEDS = 24;
if (Number(process.versions.node.split('.')[0]) < NEEDS) {
  console.error(`walkie needs Node ${NEEDS} or newer, and this is ${process.versions.node}. https://nodejs.org\nwalkie 需要 Node ${NEEDS} 或更新的版本，现在是 ${process.versions.node}。`);
  process.exit(1);
}
