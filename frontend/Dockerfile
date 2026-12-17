FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The API is reached through nginx at /api (see nginx.conf), so the default works as-is.
ARG VITE_API_URL=/api
ARG VITE_SHOW_DEMO_LOGIN=false
ENV VITE_API_URL=$VITE_API_URL VITE_SHOW_DEMO_LOGIN=$VITE_SHOW_DEMO_LOGIN
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
