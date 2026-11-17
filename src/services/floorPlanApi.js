import { auth } from "../firebaseConfig";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be logged in.");
  }

  const token = await user.getIdToken();

  return {
    Authorization: `Bearer ${token}`,
  };
}

async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || `Request failed: ${response.status}`
    );
  }

  return data;
}

// Retrieve all floor plans
export async function getFloorPlans() {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/floor-plans`,
    { headers }
  );

  return handleResponse(response);
}

// Upload a floor plan
export async function uploadFloorPlan(formData) {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/floor-plans`,
    {
      method: "POST",
      headers,
      body: formData,
    }
  );

  return handleResponse(response);
}

// Delete a floor plan
export async function deleteFloorPlan(id) {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/floor-plans/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers,
    }
  );

  return handleResponse(response);
}

export function getFloorPlanImageUrl(fileUrl) {
  if (!fileUrl) {
    return "/sample-floor-plan.svg";
  }

  if (
    /^https?:\/\//i.test(fileUrl) ||
    fileUrl.startsWith("data:") ||
    !fileUrl.startsWith("/uploads/")
  ) {
    return fileUrl;
  }

  const apiOrigin = new URL(API_BASE_URL).origin;

  return new URL(fileUrl, apiOrigin).toString();
}
