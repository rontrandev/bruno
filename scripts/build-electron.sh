#!/bin/bash

if [ ! -f packages/bruno-app/dist/index.html ]; then
  echo "Renderer build is missing packages/bruno-app/dist/index.html. Run npm run build:web before packaging." >&2
  exit 1
fi

# Remove out directory
rm -rf packages/bruno-electron/out

# Remove web directory
rm -rf packages/bruno-electron/web

# Create a new web directory
mkdir packages/bruno-electron/web

# Copy build
if ! cp -r packages/bruno-app/dist/* packages/bruno-electron/web; then
  echo "Failed to copy the renderer build." >&2
  exit 1
fi
if [ ! -f packages/bruno-electron/web/index.html ]; then
  echo "The renderer index was not copied into packages/bruno-electron/web." >&2
  exit 1
fi


# Update static paths
sed -i'' -e 's@/static/@static/@g' packages/bruno-electron/web/**.html
sed -i'' -e 's@/static/font@../../static/font@g' packages/bruno-electron/web/static/css/**.**.css

# Remove sourcemaps
find packages/bruno-electron/web -name '*.map' -type f -delete

if [ "$1" == "snap" ]; then
  echo "Building snap distribution"
  npm run dist:snap --workspace=packages/bruno-electron 
elif [ "$1" == "mac" ]; then
  echo "Building mac distribution"
  npm run dist:mac --workspace=packages/bruno-electron
elif [ "$1" == "win" ]; then
  echo "Building windows distribution"
  npm run dist:win --workspace=packages/bruno-electron
elif [ "$1" == "deb" ]; then
  echo "Building debian distribution"
  npm run dist:deb --workspace=packages/bruno-electron
elif [ "$1" == "rpm" ]; then
  echo "Building rpm distribution"
  npm run dist:rpm --workspace=packages/bruno-electron
elif [ "$1" == "linux" ]; then
  echo "Building linux distribution"
  npm run dist:linux --workspace=packages/bruno-electron
else
  echo "Please pass a build distribution type"
fi
