import { handleScimRequest } from "@/lib/auth/enterprise";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  return handleScimRequest(req, "Groups");
}

export async function POST(req: Request): Promise<Response> {
  return handleScimRequest(req, "Groups");
}

export async function PUT(req: Request): Promise<Response> {
  return handleScimRequest(req, "Groups");
}

export async function PATCH(req: Request): Promise<Response> {
  return handleScimRequest(req, "Groups");
}

export async function DELETE(req: Request): Promise<Response> {
  return handleScimRequest(req, "Groups");
}
