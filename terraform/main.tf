provider "aws" {
  region                      = "us-east-1"
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true

  endpoints {
    ec2 = "http://localhost:4566"
    iam = "http://localhost:4566"
  }
}

resource "aws_security_group" "shopflow_sg" {
  name        = "shopflow-local-sg"
  description = "Security group for ShopFlow Local Stack"
  
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 4000
    to_port     = 4000
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_instance" "shopflow_node" {
  ami                    = "ami-00000000"
  instance_type          = "t3.medium"
  vpc_security_group_ids = [aws_security_group.shopflow_sg.id]

  tags = {
    Name = "LocalStack-Mock-Server"
  }
}