import { auth } from "../config/firebaseAdmin.js";

export const verifyFirebaseToken = async (req, res, next) => {
    try{
        const authorization = req.headers.authorization;

        if(!authorization?.startsWith("Bearer ")){
            return res.status(401).json({ message: "Unauthorized" });
        }

        const token = authorization.split(" ")[1];

        const decodedToken = await auth.verifyIdToken(token);

        req.user = decodedToken;
        next();
    } catch(error) {
        console.error("Token verification error:", error.message);

        return res.status(401).json({ message: "Invalid or expired authentication token" });
    }
}

export function requireAdmin(req, res, next) {
    if(!req.user?.admin){
        return res.status(403).json({ message: "Admin access required" });
    }

    next();
}