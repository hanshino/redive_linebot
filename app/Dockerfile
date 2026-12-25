FROM node:24.24.0-bookworm AS build

# Install dumb-init
RUN apt-get update && apt-get install -y --no-install-recommends dumb-init

WORKDIR /usr/src/app

COPY package*.json ./
COPY yarn.lock ./

# The compiler is a devDependency, so the build needs the full install.
RUN yarn install --frozen-lockfile

# Compile every .ts file to dist/, keeping the directory layout (see tsconfig.build.json).
COPY . .
RUN yarn build

# Drop the devDependencies again: only node_modules and dist/ leave this stage.
RUN yarn install --production=true --frozen-lockfile

#### Build Time Finished ####

FROM node:24.24.0-bookworm-slim

LABEL Name="redive機器人核心"
LABEL description="機器人語言組，分析所有訊息，進行功能響應"
LABEL version="1.0"
LABEL maintainer="hanshino@github"

USER node
ENV NODE_ENV=production
# Stack traces point at the .ts line, through the source maps the build emits.
ENV NODE_OPTIONS=--enable-source-maps
WORKDIR /usr/src/app

COPY --from=build /usr/bin/dumb-init /usr/bin/dumb-init
COPY --chown=node:node --from=build /usr/src/app/node_modules ./node_modules
COPY --chown=node:node . /usr/src/app
# Lay the compiled .js beside its .ts source. The layout is the one the source tree has, so
# `node server.js`, `node tasks.js`, knex and every __dirname-relative path work unchanged.
COPY --chown=node:node --from=build /usr/src/app/dist/ /usr/src/app/

CMD [ "dumb-init", "yarn", "start" ]

EXPOSE 9527
