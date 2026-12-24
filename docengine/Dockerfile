# docengine: headless ElixirOffice document engine
# The release script passes the digest of the release's server image (release.sh).
ARG SERVER_IMAGE=ghcr.io/leag1234/elixiroffice-server@sha256:25e9266cc39c8215b7c28f935daf9c90656c8313b07361c830df7cef1d6376cf
FROM ${SERVER_IMAGE} AS src

FROM ubuntu@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391
ARG VERSION=0.0.0-dev
ARG REVISION=unknown
ARG REVISIONS={}
ARG SOURCE_URL=https://github.com/leag1234/elixiroffice
LABEL org.opencontainers.image.title="docengine" \
      org.opencontainers.image.description="Headless ElixirOffice document engine (x2t + docbuilder) with CLI and HTTP API" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

RUN apt-get update     && apt-get install -y --no-install-recommends python3 libstdc++6 libgcc-s1 libatomic1 poppler-utils fontconfig     && rm -rf /var/lib/apt/lists/*

# Keep the server image layout: bin/ at server/FileConverter/bin so that
# ../../../sdkjs in DoctRenderer.config resolves to /opt/docengine/sdkjs.
COPY --from=src /var/www/onlyoffice/documentserver/server/FileConverter/bin /opt/docengine/server/FileConverter/bin
COPY --from=src /var/www/onlyoffice/documentserver/sdkjs /opt/docengine/sdkjs
COPY --from=src /var/www/onlyoffice/documentserver/dictionaries /opt/docengine/dictionaries
COPY --from=src /var/www/onlyoffice/documentserver/web-apps/vendor/xregexp /opt/docengine/web-apps/vendor/xregexp
# docbuilder (module 2) needs blank templates in <bin>/empty, like DocumentServer's FileConverter.
COPY --from=src /var/www/onlyoffice/documentserver/document-templates/new/en-US/new.docx /opt/docengine/server/FileConverter/bin/empty/new.docx
COPY --from=src /var/www/onlyoffice/documentserver/document-templates/new/en-US/new.xlsx /opt/docengine/server/FileConverter/bin/empty/new.xlsx
COPY --from=src /var/www/onlyoffice/documentserver/document-templates/new/en-US/new.pptx /opt/docengine/server/FileConverter/bin/empty/new.pptx
COPY --from=src /var/www/onlyoffice/documentserver/core-fonts /opt/docengine/fonts
COPY --from=src /usr/share/fonts/truetype /usr/share/fonts/truetype

# Licences of the engine and its third-party components (spec section 6).
COPY --from=src /var/www/onlyoffice/documentserver/LICENSE.txt /var/www/onlyoffice/documentserver/3rd-Party.txt /usr/share/licenses/docengine/
COPY --from=src /var/www/onlyoffice/documentserver/license /usr/share/licenses/docengine/third-party
COPY docengine /opt/docengine/docengine
COPY tests /opt/docengine/tests
# Dockerfile ENV would strip the JSON quotes: the revisions go to a file.
RUN printf '%s\n' "$REVISIONS" > /opt/docengine/revisions.json
ENV DOCENGINE_VERSION=${VERSION} DOCENGINE_SOURCE_URL=${SOURCE_URL}
ENV PYTHONPATH=/opt/docengine     DOCENGINE_X2T=/opt/docengine/server/FileConverter/bin/x2t     DOCENGINE_WORK_ROOT=/work

# The font index (AllFonts.js, font_selection.bin) copied from the server image records the
# server paths of core-fonts; without this link x2t finds none of them and falls back to
# Liberation Sans for every family (Calibri, Cambria...).
RUN mkdir -p /var/www/elixiroffice/documentserver \
    && ln -s /opt/docengine/fonts /var/www/elixiroffice/documentserver/core-fonts
RUN useradd -u 10001 -m -d /home/docengine docengine     && mkdir -p /work     && chown 10001:10001 /work
USER 10001
WORKDIR /work
ENTRYPOINT ["python3", "-m", "docengine"]
CMD ["serve"]
