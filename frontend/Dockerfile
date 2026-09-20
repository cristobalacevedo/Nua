FROM node:20-alpine

WORKDIR /app

# Copiar archivos de definición de paquetes
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar el código fuente
COPY . .

EXPOSE 5173

# Iniciar servidor de desarrollo de Vite accesible externamente
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
