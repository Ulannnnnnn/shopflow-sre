const amqp = require('amqplib');

async function start() {
    try {
        const conn = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost:5672');
        const channel = await conn.createChannel();
        const queue = 'order_events';

        await channel.assertQueue(queue, { durable: false });
        console.log(" [*] Payment Service waiting for order events...");

        channel.consume(queue, (msg) => {
            const order = JSON.parse(msg.content.toString());
            console.log(` [PAYMENT] Processing payment for Order #${order.id} (Amount: $${order.total})`);
            
            // Имитация успешной оплаты
            console.log(` [PAYMENT] Payment successful for Order #${order.id}`);
            
            channel.ack(msg);
        }, { noAck: false });

    } catch (error) {
        console.error("Error in Payment Service:", error);
        setTimeout(start, 5000); // Рестарт при ошибке подключения
    }
}

start();