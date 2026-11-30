# Образът, който Render строи и пуска (Фаза B1). CI го строи при всеки push („Docker image builds“).
FROM node:22-alpine

# Бисквитката sid е Secure само в продукция: стойността е тук, за да не зависи от настройките на хостинга.
ENV NODE_ENV=production
WORKDIR /app

# Първо само зависимостите: слоят се преизползва, докато package*.json не се промени.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Само това, което приложението чете при работа. .dockerignore е allowlist, затова .env и .git не влизат.
COPY src ./src
COPY public ./public
COPY migrations ./migrations
COPY scripts ./scripts

USER node
# Render подава PORT (10000); 3000 е само по подразбиране за локално пускане.
EXPOSE 3000

# Render Free няма pre-deploy команда, затова миграциите и seed вървят при всеки старт.
# И двете са идемпотентни; провалена миграция спира старта, вместо сървърът да тръгне със стара схема.
# exec: node става процес 1 и получава SIGTERM от Render (src/server.js затваря пула чисто).
CMD ["sh", "-c", "node scripts/migrate.js && node scripts/seed.js && exec node src/server.js"]
