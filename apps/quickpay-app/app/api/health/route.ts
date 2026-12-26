export async function GET() {
    return Response.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        service: 'quickpay-gateway',
        version: '2.0.0',
    });
}
