const os = require('os');
const fs = require('fs-extra');
const { spawn } = require('child_process');
const path = require('path');

async function deleteFileIfExists(filePath) {
  try {
    const exists = await fs.pathExists(filePath);
    if (exists) {
      await fs.remove(filePath);
      console.log(`${filePath} has been successfully deleted.`);
    } else {
      console.log(`${filePath} does not exist.`);
    }
  } catch (err) {
    console.error(`Error while checking the existence of ${filePath}: ${err}`);
  }
}

async function removeSourceMapFiles(directory) {
  try {
    const files = await fs.readdir(directory);
    for (const file of files) {
      if (file.endsWith('.map')) {
        const filePath = path.join(directory, file);
        await fs.remove(filePath);
        console.log(`${filePath} has been successfully deleted.`);
      }
    }
  } catch (error) {
    console.error(`Error while deleting .map files: ${error}`);
  }
}

async function execCommandWithOutput(command) {
  return new Promise((resolve, reject) => {
    const childProcess = spawn(command, {
      stdio: 'inherit',
      shell: true
    });
    childProcess.on('error', (error) => {
      reject(error);
    });
    childProcess.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command exited with code ${code}.`));
      }
    });
  });
}

async function main() {
  try {
    const rendererIndex = 'packages/bruno-app/dist/index.html';
    const rendererExists = await fs.stat(rendererIndex).then((stat) => stat.isFile()).catch(() => false);
    if (!rendererExists) {
      throw new Error(`Renderer build is missing ${rendererIndex}. Run npm run build:web before packaging.`);
    }

    // Remove out directory
    if (!process.argv.includes('--prepare-only')) {
      await deleteFileIfExists('packages/bruno-electron/out');
    }

    // Remove web directory
    await deleteFileIfExists('packages/bruno-electron/web');

    // Create a new web directory
    await fs.ensureDir('packages/bruno-electron/web');
    console.log('The directory has been created successfully!');

    // Copy build
    await fs.copy('packages/bruno-app/dist', 'packages/bruno-electron/web');
    if (!(await fs.stat('packages/bruno-electron/web/index.html')).isFile()) {
      throw new Error('The renderer index was not copied into packages/bruno-electron/web.');
    }

    // Update static paths
    const files = await fs.readdir('packages/bruno-electron/web');
    for (const file of files) {
      if (file.endsWith('.html')) {
        let content = await fs.readFile(`packages/bruno-electron/web/${file}`, 'utf8');
        content = content.replace(/\/static/g, './static');
        await fs.writeFile(`packages/bruno-electron/web/${file}`, content);
      }
    }

    // update font load paths
    const cssDir = path.join('packages/bruno-electron/web/static/css');
    try {
      const cssFiles = await fs.readdir(cssDir);
      for (const file of cssFiles) {
        if (file.endsWith('.css')) {
          const filePath = path.join(cssDir, file);
          let content = await fs.readFile(filePath, 'utf8');
          content = content.replace(/\/static\/font/g, '../../static/font');
          await fs.writeFile(filePath, content);
        }
      }
    } catch (error) {
      console.error(`Error updating font paths: ${error}`);
    }

    // Remove sourcemaps
    await removeSourceMapFiles('packages/bruno-electron/web');

    if (process.argv.includes('--prepare-only')) {
      console.log('Renderer prepared for Electron packaging.');
      return;
    }

    // Run npm dist command
    console.log('Building the Electron distribution');

    // Determine the OS and set the appropriate argument
    let osArg;
    if (os.platform() === 'win32') {
      osArg = 'win';
    } else if (os.platform() === 'darwin') {
      osArg = 'mac';
    } else {
      osArg = 'linux';
    }

    await execCommandWithOutput(`npm run dist:${osArg} --workspace=packages/bruno-electron`);
  } catch (error) {
    console.error('An error occurred:', error);
    process.exitCode = 1;
  }
}

main();
