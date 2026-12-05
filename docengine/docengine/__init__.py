"""docengine: headless ElixirOffice document engine."""

import os

# Set by the image build (release.sh passes the ElixirOffice release version).
__version__ = os.environ.get("DOCENGINE_VERSION") or "0.0.0-dev"
