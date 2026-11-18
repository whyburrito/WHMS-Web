import { auth, db } from "../config/firebaseAdmin.js";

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

export async function requireAdmin(req, res, next) {
    if (req.user?.admin === true) {
        return next();
    }

    try {
        if (req.user?.uid) {
            const userDoc = await db.collection("users").doc(req.user.uid).get();
            if (userDoc.exists) {
                const data = userDoc.data();
                if (data?.role === "admin" || data?.isAdmin === true) {
                    return next();
                }
            }
        }
    } catch (error) {
        console.error("Admin role verification error:", error.message);
    }

    return res.status(403).json({ message: "Admin access required" });
}
