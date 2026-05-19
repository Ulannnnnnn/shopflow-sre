FROM node:18-alpine
WORKDIR /app
# Копируем package.json
COPY package*.json ./
RUN npm install
# Явно копируем всё содержимое папки
COPY . .
# Проверяем, что файлы на месте (для отладки можно добавить RUN ls -l)
CMD ["node", "index.js"]