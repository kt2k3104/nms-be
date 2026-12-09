export default () => ({
  app: {
    port: Number(process.env.APP_PORT || 9000),
    token_jwt_secret_key: process.env.TOKEN_JWT_SECRET_KEY,
  },
  database: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: Number(process.env.POSTGRES_PORT || 5432),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    db: process.env.POSTGRES_DB,
  },
});
