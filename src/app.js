import express from "express";
import cors from "cors";

const app = express();

// Basic Configuration
app.use(express.json({limit:"16kb"}));
app.use(express.urlencoded({extended:true,limit:"16kb"}));
app.use(express.static("public"));
app.use(cookieParser())

// cors configuration
app.use(cors({
    origin:process.env.CORS_ORIGIN?.split(",") || "http://localhost:5173",
    credentials:true,
    methods:["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
    allowedHeaders:["Content-Type","Authorization"],
}))
// import the routes

import healthCheckRouter  from "./routes/healthcheck.routes.js";
import authRouter from "./routes/auth.routes.js";
import { ApiError } from "./utils/api-error.js";
import cookieParser from "cookie-parser";

app.use("/api/v1/healthcheck",healthCheckRouter)
app.use("/api/v1/auth",authRouter)


app.get("/",(req,res) => {
    res.send('Homepage')
})

app.use((err, req, res, next) => {
  // If error is instance of ApiError
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      statusCode: err.statusCode,
      success: err.success,
      message: err.message,
      errors: err.errors,
      data: err.data,
    });
  }

  // Fallback for unknown errors
  return res.status(500).json({
    statusCode: 500,
    success: false,
    message: err.message || "Internal Server Error",
  });
});


export default app;